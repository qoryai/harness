// Tests of the preflight of running-a-software-workflow (lib/preflight.cjs): the browser, the
// app that the serve command starts, and the sign-in of the demo scripts, and the points that
// a missing part writes, which check points passes and end sends with the verdict escalate,
// and of the verb film (verbs/film.cjs), which stores the film or the pictures of a scenario.
// The tests that open a page start a real browser, and skip when this machine has none; the
// tests of a film also skip with no ffmpeg and ffprobe.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const dgram = require('node:dgram');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const test = require('node:test');

// A run of Build sets QORY_RUN_ID, which changes where the verbs read the build plan from.
// Only the tests of a run set it.
delete process.env.QORY_RUN_ID;

const MODULES = path.join(__dirname, '../modules');
const PLUGIN = path.join(MODULES, 'core');
const SKILL = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
const { main } = require(path.join(PLUGIN, 'skills/running-a-workflow/checks.cjs'));
const { LIBRARY } = require(path.join(PLUGIN, 'skills/running-a-workflow/lib/registry.cjs'));
const { preflight } = require(path.join(SKILL, 'workflow-checks.cjs'))(LIBRARY);
const runLists = require(path.join(SKILL, 'lib/run-lists.cjs'));
const { BROWSER_START_MS, HIGHLIGHT, OPEN_MS, findBrowser, highlightOf, keyOf } =
  require(path.join(SKILL, 'lib/browser.cjs'));
const replay = require(path.join(SKILL, 'lib/replay.cjs'));

const { signInSetups } = replay;
const { watch } = require('./first-line.js');
const { shSpawn } = require('./sh-fakes.js');
const composed = require('./composed-home.js');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'preflight-test-')));
// OUTSIDE is the plugin folder of a home that qory composed with no inputs.json: a session
// outside a run, as the checks read it. The checkout's modules/core is in no home.
const OUTSIDE = composed.compose(path.join(tmp, 'outside-home'));
// RUN_PLUGIN is the plugin folder of a home whose inputs.json has run_id run_1: a session in
// that run.
const RUN_PLUGIN = composed.runHome(path.join(tmp, 'run-home'));
// viaSh starts each fake program in tmp through /bin/sh; see scripts/sh-fakes.js.
const viaSh = shSpawn(tmp);
// DECOY is the QORY_HARNESS_HOME of every call with an env: its inputs.json has a review session
// and a workflow under the rule of Build's commits.
const DECOY = composed.decoy(path.join(tmp, 'decoy-home'), {
  review_session: { reports: path.join(tmp, 'decoy-r') },
  workflow: { name: 'write-acceptance-checks' } });
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// harnessHome returns a new harness home whose inputs.json has the members of qory.
const harnessHome = (qory) => {
  const dir = fs.mkdtempSync(path.join(tmp, 'home-'));
  fs.writeFileSync(path.join(dir, 'inputs.json'), JSON.stringify({ qory }));
  return dir;
};
// pluginIn returns the plugin folder of a verb in the harness home home, <home>/modules/core:
// its modules core and software-factory are links to those of this tree, as qory links them,
// so that the preflight reads the lists of the run from <home>/inputs.json. The plugin folder
// PLUGIN is in no harness home, so the sign-in tests read no list, and the serve command gets
// APP_SECRET, the password of the app.
const pluginIn = (home) => {
  fs.mkdirSync(path.join(home, 'modules'));
  for (const name of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, name), path.join(home, 'modules', name));
  }
  return path.join(home, 'modules', 'core');
};

// A browser of this machine for the sign-in tests, as the preflight looks for it.
const BROWSER = findBrowser(process.env);
const NO_BROWSER = BROWSER ? false
  : 'no browser such as /usr/bin/chromium is installed, so no sign-in can run';
// The most time for a real browser to start in these tests. A run keeps the 15 s of
// lib/browser.cjs, but a start on a CI runner with 2 cores can take longer.
const BROWSER_MS = 60000;
// ffmpeg and ffprobe for the tests of a film, which skip when this machine has none.
const FFMPEG = findBrowser(process.env, ['ffmpeg']);
const FFPROBE = findBrowser(process.env, ['ffprobe']);
const NO_FILM = NO_BROWSER || (FFMPEG && FFPROBE ? false : 'no ffmpeg and ffprobe, so no film');

const P01 = {
  text: 'The dev container has no browser, so the run could not open the app.',
  action: 'run_again',
  fix: 'Add a browser to the dev container.',
};
const P02_TEXT = 'The app did not start in the dev container, so the run could not check the app.';
const P03_FIX = 'Ask an owner or admin of your organisation to add each sign-in variable with ' +
  'the prefix AGENT_ in Workspace settings > Secrets and variables > Variables.';
const P03_SETUP_FIX = 'Make the sign-in of the app work with the variables set.';
const p03SetupText = (names) => `The sign-in of the app failed with the values of ${names} ` +
  'set in the workspace\'s variables.';
const p03Text = (names) => 'The run could not sign in to the app: the workspace has no ' +
  `AGENT_ variable with a value for ${names}.`;

// The app of the sign-in tests: a sign-in form at /sign-in that sends the reader to /orders
// when the password is APP_SECRET, and shows the form again when it is not. /away redirects
// to the form of another origin, the port OTHER_PORT, /link and /framed show a link to it and
// a frame of it, /clock shows "Start" and, 1.5 s after its load, "Done", /popup posts the
// form to it in a new window, /popup-same opens /orders in a new window at the submit, /leak
// sends the password as a host name of that port at the submit, /script-away opens it 0.2 s
// after the load, /stuck runs a script without end once the window gets the width 768 px,
// /alert shows the form with an
// alert at its load and at each key, /long-<word> shows the word 3000 px down, and /gone
// answers with 404. The other origin adds a line to the file
// OTHER_LOG for each request.
const APP = `
const fs = require('fs');
const http = require('http');
const other = 'http://127.0.0.1:' + process.env.OTHER_PORT + '/sign-in';
let served = false;
const page = (body) => '<!doctype html><html><body>' + body + '</body></html>';
const bar = (color, body) => '<!doctype html><html><body style="margin: 0"><div id="bar" ' +
  'style="height: 60px; background: ' + color + '"></div>' + body + '</body></html>';
const form = (wrong) => page('<form method="post" action="/session">' +
  (wrong ? '<p>Wrong password</p>' : '') + '<input id="email" name="email">' +
  '<input id="password" name="password" type="password">' +
  '<button type="submit">Sign in</button></form>');
// The page /images-<kind> has a header that slides away below the top of the page, and three
// red images far apart, or with the kind bare eleven tall ones with no size in the page. The
// kind is how the images load, and what the page does on a scroll.
const red = (height) => '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="' + height +
  '"><rect width="300" height="' + height + '" fill="#ff0000"/></svg>';
const answered = new Set();
const images = (kind) => '<!doctype html><html><body style="margin: 0"><div id="head" style="' +
  'position: fixed; top: 0; width: 100%; height: 40px; background: #0000ff; ' +
  'transition: top 0.3s"></div>' + Array.from({ length: kind === 'bare' ? 11 : 3 }, (_, n) =>
  '<div style="height: ' + (kind === 'bare' ? 600 : 1300) + 'px"></div><img alt="" ' +
  (kind === 'bare' ? '' : 'width="300" height="200" ') + 'style="display: block" ' +
  (kind === 'script' ? 'data-src' : 'loading="lazy" src') + '="/image-' + kind + '-' + (n + 1) +
  '">').join('') +
  '<div style="height: 1300px"></div><script>const head = document.getElementById("head");' +
  'addEventListener("scroll", () => { head.style.top = scrollY > 0 ? "-40px" : "0"; });' +
  (kind === 'script' ? 'const seen = new IntersectionObserver((all) => all.forEach((one) => {' +
    'if (one.isIntersecting) one.target.src = one.target.dataset.src; }));' +
    'document.querySelectorAll("img").forEach((one) => seen.observe(one));' : '') +
  (kind === 'grow' ? 'addEventListener("scroll", () => { if (scrollY + 2 * innerHeight < ' +
    'document.body.scrollHeight) return; const more = document.createElement("div"); ' +
    'more.style.height = "1500px"; document.body.append(more); });' : '') +
  (kind === 'busy' ? 'addEventListener("scroll", () => { const end = Date.now() + 1500; ' +
    'while (Date.now() < end); }, { once: true });' : '') +
  '</script></body></html>';
const image = (url, res) => {
  const send = () => {
    res.writeHead(200, { 'content-type': 'image/svg+xml' });
    res.end(red(url.startsWith('/image-bare') ? 800 : 200));
  };
  if (url === '/image-never-2') return;
  if (!url.startsWith('/image-slow') || answered.has(url)) send();
  else setTimeout(send, 2000);
  answered.add(url);
};
http.createServer((req, res) => {
  if (req.url.startsWith('/image-')) return image(req.url, res);
  if (req.url.startsWith('/images-')) {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(images(req.url.slice(8)));
  }
  if (req.method === 'POST' && req.url === '/session') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      if (new URLSearchParams(body).get('password') === process.env.APP_SECRET) {
        res.writeHead(303, { Location: '/orders' });
        res.end();
      } else {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(form(true));
      }
    });
    return;
  }
  if (req.url === '/away') {
    res.writeHead(302, { Location: other });
    res.end();
    return;
  }
  if (req.url === '/never') return;
  if (req.url === '/cart/add') {
    const count = (/count=([0-9]+)/.exec(req.headers.cookie) || [0, 0])[1];
    res.writeHead(303, { Location: '/cart', 'set-cookie': 'count=' + (Number(count) + 1) + '; Path=/' });
    return res.end();
  }
  if (req.url === '/cart') {
    const count = (/count=([0-9]+)/.exec(req.headers.cookie) || [0, 0])[1];
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(bar(['#0000ff', '#00ff00', '#ff0000'][count], '<p>In the cart: ' + count +
      '</p><a id="add" href="/cart/add">Add</a>'));
  }
  // A part that a click opens, and that the page closes at a width from or up to that of its path.
  if (req.url.startsWith('/panel-')) {
    const [side, width] = req.url.slice(7).split('-');
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(bar('#0000ff', '<button id="open">Open</button><script>const show = (color) => {' +
      'document.getElementById("bar").style.background = color; };' +
      'document.getElementById("open").onclick = () => show("#ff0000");addEventListener("resize", ' +
      '() => { if (innerWidth ' + (side === 'phone' ? '>' : '<') + width + ') show("#0000ff"); });' +
      '</script>'));
  }
  if (req.url === '/slow' && !served) {
    served = true;
    setTimeout(() => res.end(page('<h1>Built</h1>')), 12000);
    return;
  }
  res.writeHead(req.url === '/gone' ? 404 : 200, { 'content-type': 'text/html' });
  if (req.url.startsWith('/long')) {
    res.end(page('<div style="height: 3000px">Top</div><h1>' + req.url.slice(6) + '</h1>'));
  }
  else if (req.url === '/link') res.end(page('<a id="go" href="' + other + '">Go</a>'));
  else if (req.url === '/script-away') {
    res.end(page('<h1>Orders</h1><script>addEventListener("load", () => setTimeout(() => { ' +
      'location.href = "' + other + '"; }, 200));</script>'));
  }
  else if (req.url === '/stuck') {
    res.end(page('<h1>Orders</h1><script>addEventListener("resize", () => { ' +
      'while (innerWidth === 768); });</script>'));
  }
  else if (req.url === '/framed') res.end(page('<iframe src="' + other + '"></iframe>'));
  else if (req.url === '/popup-same') {
    res.end(form(false).replace('<form ', '<form onsubmit="event.preventDefault();' +
      'window.open(\\'/orders\\')" '));
  } else if (req.url === '/popup') {
    res.end(form(false).replace('action="/session"', 'action="' + other + '" target="_blank"'));
  } else if (req.url === '/leak') {
    res.end(form(false).replace('</body>', '<script>document.forms[0].addEventListener(' +
      '"submit", (e) => { e.preventDefault(); location.href = "http://" + ' +
      'document.getElementById("password").value + ".localhost:' + process.env.OTHER_PORT +
      '/"; });</script></body>'));
  }
  else if (req.url === '/clock') {
    res.end(page('<h1 id="t">Start</h1><script>setTimeout(() => { document.getElementById("t")' +
      '.textContent = "Done"; }, 1500);</script>'));
  }
  else if (req.url === '/alert') {
    res.end(form(false).replace('</body>', '<script>alert("Welcome");' +
      'addEventListener("keydown", () => alert("Key"));</script></body>'));
  } else res.end(req.url === '/orders' ? page('<h1>Order 1042</h1>') : form(false));
}).listen(Number(process.env.APP_PORT), '127.0.0.1');
if (process.env.OTHER_PORT) {
  http.createServer((req, res) => {
    fs.appendFileSync(process.env.OTHER_LOG, req.method + ' ' + req.url + '\\n');
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(form(false));
  }).listen(Number(process.env.OTHER_PORT), '127.0.0.1');
}
`;

const SIGN_IN = [
  { do: 'open', url: '/sign-in' },
  { do: 'type', target: '#email', text: 'ana@example.com' },
  { do: 'type', target: '#password', variable: 'DEMO_PASSWORD' },
  { do: 'press', key: 'Enter' },
];

// script returns a demo script of scenario with setup.
const script = (scenario, setup) => ({
  scenario, title: 'Two parcels, one date', evidence: 'film', source: { version: 1 }, setup,
  steps: [{ step: 1, title: 'Open the order.', expected: 'The order shows.',
    actions: [{ do: 'click', target: 'text=Order 1042' }] }],
});

let folders = 0;

// checkout returns a new folder with the app in app/server.cjs and an artifact folder in
// .qory/artifacts.
function checkout() {
  const dir = path.join(tmp, `run-${++folders}`);
  fs.mkdirSync(path.join(dir, 'app'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.qory', 'artifacts'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'app', 'server.cjs'), APP);
  return { dir, root: path.join(dir, '.qory', 'artifacts') };
}

// freePort resolves to a port of 127.0.0.1 that nothing listens on, a different one at each
// call. It is below the ports that Linux, from 32768, and macOS, from 49152, give to a socket
// that asks for any port, so that none of these gets it before the app listens.
const takenPorts = new Set();
async function freePort() {
  const port = 20000 + Math.floor(Math.random() * 12000);
  if (takenPorts.has(port)) return freePort();
  takenPorts.add(port);
  return await isFree(port) ? port : freePort();
}

// run runs the preflight in the checkout dir with root as its artifact folder.
function run({ dir, root }, parts, { env = {}, plugin = OUTSIDE, ...options } = {}) {
  const io = { cwd: dir, home: process.env.HOME, plugin,
    env: { ...process.env, ...env }, preflight: { startMs: 5000, ...options } };
  const done = preflight.preflight(io, root, { scripts: [], replay: RUNNER, ...parts });
  // Each finding starts with the step for the session, within 100 characters.
  const first = watch();
  done.findings.forEach((finding) => first.firstLine(finding.split('\n')[0]));
  first.check(done.status);
  return done;
}

// cappedPlugin returns the plugin folder of a home whose inputs.json has the cap ms of a shell
// call, as qory writes it, or no cap without ms, and cappedEnv an env object bound to that home.
function cappedPlugin(ms) {
  const home = path.join(tmp, `capped-${++folders}`);
  return composed.runHome(home, { runtime_limits: { shell_call_max_ms: ms } });
}
function cappedEnv(ms) {
  const env = {};
  runLists.bindHome(env, path.join(cappedPlugin(ms), '..', '..'));
  return env;
}

// call runs the checks script with argv, and returns { status, out, err }. A QORY_HARNESS_HOME
// of deps.env names the home of the session, as qory sets it, so the script starts from
// <home>/modules/core of that home, composed; deps.plugin gives another plugin folder. The call
// itself gets DECOY as QORY_HARNESS_HOME: the checks read only the home of the plugin folder.
function call(argv, deps = {}) {
  let out = '';
  let err = '';
  const status = main(argv, {
    out: { write: (chunk) => { out += chunk; } },
    err: { write: (chunk) => { err += chunk; } },
    plugin: composed.pluginOf(deps.env, OUTSIDE), cwd: tmp, spawn: viaSh, ...deps,
    ...(deps.env ? { env: { ...deps.env, QORY_HARNESS_HOME: DECOY } } : {}),
  });
  return { status, out, err };
}

const points = (root) => JSON.parse(fs.readFileSync(path.join(root, 'points.json'), 'utf8'));

// stub writes a qory that records each call's arguments in the file args, prints a work item
// of the run, pulls no verdict, and records the verdict escalate.
function stub() {
  const bin = path.join(tmp, `bin-${++folders}`);
  const store = path.join(bin, 'store');
  fs.mkdirSync(store, { recursive: true });
  const args = path.join(bin, 'args');
  fs.writeFileSync(path.join(bin, 'index.json'), JSON.stringify({ artifacts: [] }));
  fs.writeFileSync(path.join(bin, 'qory'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${args}'\n` +
    `case "$*" in\n'work-item show') echo '{"run":{"id":"run_9f4n2"}}'; exit 0;;\n` +
    `'artifact pull verdict') cp '${bin}/index.json' '${store}/index.json'; echo '${store}/'; ` +
    'exit 0;;\nesac\necho "Recorded the verdict escalate."\nexit 0\n', { mode: 0o755 });
  return { args, env: { ...process.env, QORY_RUN_ID: 'run-1',
    PATH: `${bin}${path.delimiter}${process.env.PATH}` } };
}

test('preflight: with the app stopped, the session ends escalate with the point of the app', async () => {
  const here = checkout();
  const port = await freePort();
  const command = `node app/missing.cjs --port ${port}`;
  const done = run(here, { serve: { command, url: `http://127.0.0.1:${port}/`, cwd: here.dir } },
    { browsers: [process.execPath] });
  assert.equal(done.status, 1);
  assert.equal(done.findings.length, 1);
  const [first, why, fix] = done.findings[0].split('\n');
  assert.equal(first, 'End the session with points.json: the app did not start in the dev ' +
    'container.');
  assert.match(why, new RegExp('^the command exited with 1 before the address of the app ' +
    'returned a response\\. The output of the command is in .*serve\\.log\\.$'));
  assert.equal(fix, `The fix of its point: Make ${command} start the app in the dev ` +
    'container.');
  assert.equal(done.last, 'Checked the browser and the app: 1 of 2 parts is missing, and ' +
    'points.json has a point run_again for each.');
  assert.match(fs.readFileSync(path.join(here.root, '.reports/preflight/serve.log'), 'utf8'),
    /Cannot find module/);
  // The text of the point is about the missing part, and its fix line has the step after it.
  const [point] = points(here.root);
  assert.deepEqual(Object.keys(point), ['text', 'action', 'fix']);
  assert.equal(point.text, P02_TEXT);
  assert.equal(point.action, 'run_again');
  assert.equal(point.fix, `Make ${command} start the app in the dev container.`);
  // The session checks the points, then the end check sends them with the verdict escalate.
  const file = path.join(here.root, 'points.json');
  const checked = call(['check', 'points', file], { cwd: here.dir });
  assert.equal(checked.status, 0, checked.out + checked.err);
  const { args, env } = stub();
  const ended = call(['end', here.root], { env, plugin: RUN_PLUGIN });
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.match(ended.err, new RegExp('^Checked points\\.json: the run ended with it, and ' +
    'qory run verdict escalate exited with 0'));
  assert.deepEqual(fs.readFileSync(args, 'utf8').split('\n')
    .filter((line) => line.startsWith('run verdict')), [`run verdict escalate --points ${file}`]);
});

test('preflight: an app whose address responds passes, and its command stops after', async () => {
  const here = checkout();
  const port = await freePort();
  const done = run(here, { serve: { command: 'node app/server.cjs',
    url: `http://127.0.0.1:${port}/sign-in`, cwd: here.dir } },
  { browsers: [process.execPath], env: { APP_PORT: String(port) } });
  assert.deepEqual(done.findings, []);
  assert.equal(done.status, 0);
  assert.equal(done.last, 'Checked the browser and the app: each part is there, and no ' +
    'sign-in: no demo script types a variable in its setup.');
  assert.equal(fs.existsSync(path.join(here.root, 'points.json')), false);
  // The serve command no longer runs, so the port is free again.
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  server.close();
});

test('preflight: an app whose address does not respond in time is missing', () => {
  const here = checkout();
  const done = run(here, { serve: { command: 'sleep 30', url: 'http://127.0.0.1:9/',
    cwd: here.dir } }, { browsers: [process.execPath], startMs: 1000 });
  assert.equal(done.status, 1);
  assert.match(done.findings[0].split('\n')[1],
    /^the address returned no response within 1 s\. /);
  assert.equal(points(here.root)[0].text, P02_TEXT);
});

test('preflight: no browser writes the point of the browser, and with no serve checks no app', () => {
  // As on main: with no serve command the replay program still looks for the browser.
  const here = checkout();
  const done = run(here, { serve: null, scripts: [script('scenario-1', SIGN_IN)] },
    { browsers: [path.join(tmp, 'no-browser')] });
  assert.equal(done.status, 1);
  assert.equal(done.findings[0].split('\n')[0],
    'End the session with points.json: the dev container has no browser.');
  assert.equal(done.findings[0].split('\n')[2], `The fix of its point: ${P01.fix}`);
  assert.equal(done.findings[0].split('\n')[3], 'Kind: outside');
  assert.match(done.last, /^Checked the browser: 1 of 1 part is missing/);
  assert.deepEqual(points(here.root), [P01]);
  assert.equal(call(['check', 'points', path.join(here.root, 'points.json')],
    { cwd: here.dir }).status, 0);
  // With a browser and no serve command, the preflight passes.
  const passed = run(checkout(), { serve: null }, { browsers: [process.execPath] });
  assert.equal(passed.status, 0);
  assert.equal(passed.last, 'Checked the browser: each part is there, and no app or sign-in: ' +
    'the build plan has no serve command.');
  // Catches: a harness with no demo surface and no serve command that checks nothing, while
  // main checked the browser there.
  const bare = checkout();
  const missing = run(bare, { serve: null, replay: null },
    { browsers: [path.join(tmp, 'no-browser')] });
  assert.equal(missing.status, 1);
  assert.deepEqual(missing.findings, done.findings);
  assert.equal(missing.last, done.last);
  assert.deepEqual(points(bare.root), [P01]);
  const found = run(checkout(), { serve: null, replay: null }, { browsers: [process.execPath] });
  assert.equal(found.status, 0);
  assert.equal(found.last, passed.last);
});

// A missing part is a fault of the factory, not a decision for a member: with an outbox
// folder in the inputs of the run, the preflight writes fault.json in place of points, and the
// end check stops the run with it, also beside a point that the member would else decide on.
test('preflight: with an outbox folder, a missing part writes fault.json and the run stops', () => {
  const here = checkout();
  const inputs = path.join(tmp, `inputs-${++folders}`, 'inputs.json');
  const outbox = path.join(path.dirname(inputs), '.qory', 'outbox');
  fs.mkdirSync(outbox, { recursive: true });
  composed.writeInputs(inputs, { qory: { run_id: 'run-1', harness_extensions: {}, outbox } });
  const member = { text: 'The proposal does not state which customers see the new price.',
    action: 'run_again' };
  fs.writeFileSync(path.join(here.root, 'points.json'), JSON.stringify([member]));
  const done = run(here, { serve: null, inputs }, { browsers: [path.join(tmp, 'no-browser')] });
  assert.equal(done.status, 1);
  const [first, , fix, kind] = done.findings[0].split('\n');
  assert.equal(first, 'End the session with fault.json: the dev container has no browser.');
  assert.equal(fix, `The fix: ${P01.fix}`);
  assert.equal(kind, 'Kind: outside');
  // The last line is the line that ends the session, in the form of a stop of running-checks,
  // with the cause of the first line of the result of the replay program, which lacks its tool.
  assert.equal(done.last, 'The run stopped at the app check, because the dev container has no ' +
    'browser.');
  for (const skill of ['software-factory/skills/running-checks',
    'browser-screens/skills/scripting-demos']) {
    const text = fs.readFileSync(path.join(MODULES, skill, 'SKILL.md'), 'utf8')
      .replace(/\s+/g, ' ');
    assert.ok(text.includes('starts with "The run stopped at"'), skill);
  }
  const reason = `${P01.text} ${P01.fix}`;
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(here.root, 'fault.json'), 'utf8')),
    { reason, module: 'software-factory' });
  // The points.json of the member stays as it was: the preflight adds no point.
  assert.deepEqual(points(here.root), [member]);
  // The end check writes the fault to the outbox and runs no verdict, so the run pauses.
  const { args, env } = stub();
  const ended = call(['end', here.root, '--inputs', inputs], { env, plugin: RUN_PLUGIN });
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.match(ended.err, /Checked fault\.json, so the run stops: wrote it to the outbox/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(outbox, 'fault.json'), 'utf8')),
    { reason, module: 'software-factory' });
  assert.equal((fs.existsSync(args) ? fs.readFileSync(args, 'utf8') : '').split('\n')
    .filter((line) => line.startsWith('run verdict')).length, 0);
  // A retry that passes removes the fault.json that the preflight wrote.
  const passed = run(here, { serve: null, inputs }, { browsers: [process.execPath] });
  assert.equal(passed.status, 0);
  assert.equal(fs.existsSync(path.join(here.root, 'fault.json')), false);
  assert.deepEqual(points(here.root), [member]);
  // A fault.json that another step wrote stays.
  const other = { reason: 'The run stopped at the check of the plan, because its format ' +
    'checks could not start.' };
  fs.writeFileSync(path.join(here.root, 'fault.json'), JSON.stringify(other));
  assert.equal(run(here, { serve: null, inputs }, { browsers: [process.execPath] }).status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(here.root, 'fault.json'), 'utf8')),
    other);
});

// outboxInputs returns the path of a new inputs.json of run-1 with an outbox folder.
function outboxInputs() {
  const inputs = path.join(tmp, `inputs-${++folders}`, 'inputs.json');
  const outbox = path.join(path.dirname(inputs), '.qory', 'outbox');
  fs.mkdirSync(outbox, { recursive: true });
  composed.writeInputs(inputs, { qory: { run_id: 'run-1', harness_extensions: {}, outbox } });
  return inputs;
}

// Only a part whose fix is Qory's, a tool such as the browser, stops the run: a part that a
// change to the repository or a setting of the workspace fixes stays a point, also with an
// outbox folder. With both, the fault wins, and the line names the cause of each part.
test('preflight: with an outbox folder, a part of the repository stays a point, and a tool stops the run', () => {
  const inputs = outboxInputs();
  // The app is a part of the repository: a point, as with no outbox folder.
  const app = checkout();
  const stopped = run(app, { serve: { command: 'exit 3', url: 'http://127.0.0.1:9/',
    cwd: app.dir }, inputs }, { browsers: [process.execPath] });
  assert.equal(stopped.status, 1);
  assert.match(stopped.last, /points\.json has a point run_again for each\.$/);
  assert.equal(points(app.root)[0].text, P02_TEXT);
  assert.equal(fs.existsSync(path.join(app.root, 'fault.json')), false);
  // A missing browser that the preflight looks for itself, with no demo surface.
  const bare = checkout();
  const none = run(bare, { serve: null, replay: null, inputs },
    { browsers: [path.join(tmp, 'no-browser')] });
  assert.equal(none.last, 'The run stopped at the app check, because the dev container has ' +
    'no browser.');
  assert.ok(fs.existsSync(path.join(bare.root, 'fault.json')));
  // A missing browser and a stopped app: fault.json with both fixes, and no point.
  const both = checkout();
  const done = run(both, { serve: { command: 'exit 3', url: 'http://127.0.0.1:9/',
    cwd: both.dir }, scripts: [script('scenario-1', SIGN_IN)], inputs }, { browsers: [] });
  assert.equal(done.status, 1);
  assert.equal(done.findings.length, 2);
  assert.equal(done.last, 'The run stopped at the app check, because the dev container has no ' +
    'browser and the app did not start in the dev container.');
  const { reason } = JSON.parse(fs.readFileSync(path.join(both.root, 'fault.json'), 'utf8'));
  assert.ok(reason.startsWith(`${P01.text} ${P01.fix} ${P02_TEXT} Make exit 3 start the app`),
    reason);
  assert.equal(fs.existsSync(path.join(both.root, 'points.json')), false);
  for (const finding of done.findings) {
    assert.match(finding.split('\n')[0], /^End the session with fault\.json: /);
  }
});

test('preflight: with no browser, the app of the serve command still starts and is checked',
  async () => {
    const here = checkout();
    const port = await freePort();
    const done = run(here, { serve: { command: 'node app/server.cjs',
      url: `http://127.0.0.1:${port}/`, cwd: here.dir },
    scripts: [script('scenario-1', SIGN_IN)] },
    { browsers: [path.join(tmp, 'no-browser')], env: { APP_PORT: String(port) } });
    assert.equal(done.status, 1);
    assert.equal(done.findings.length, 1);
    assert.match(done.last, /^Checked the browser and the app: 1 of 2 parts is missing/);
    assert.deepEqual(points(here.root), [P01]);
  });

test('preflight: a missing browser and a stopped app write two points, and keep the earlier ones', () => {
  const here = checkout();
  const earlier = { text: 'The run could not run its checks script.', action: 'run_again' };
  fs.writeFileSync(path.join(here.root, 'points.json'), JSON.stringify([earlier, P01]));
  const done = run(here, { serve: { command: 'exit 3', url: 'http://127.0.0.1:9/',
    cwd: here.dir }, scripts: [script('scenario-1', SIGN_IN)] }, { browsers: [] });
  assert.equal(done.status, 1);
  assert.equal(done.findings.length, 2);
  const list = points(here.root);
  assert.deepEqual(list.map((one) => one.text), [earlier.text, P01.text, P02_TEXT]);
  assert.equal(call(['check', 'points', path.join(here.root, 'points.json')],
    { cwd: here.dir }).status, 0);
});

test('preflight: a serve command or a variable name that breaks the text of a point takes the fallback words', () => {
  const checks = (point) => {
    const here = checkout();
    const file = path.join(here.root, 'points.json');
    fs.writeFileSync(file, JSON.stringify([point]));
    const done = call(['check', 'points', file], { cwd: here.dir });
    assert.equal(done.status, 0, `${point.fix}\n${done.out}`);
  };
  const fallback = 'Make the serve command of the build plan start the app in the dev ' +
    'container.';
  for (const command of [`npm run ${'x'.repeat(500)}`, 'npm run dev\nrm -rf /']) {
    const point = preflight.pointOf('app', command);
    assert.equal(point.fix, fallback, command);
    checks(point);
  }
  for (const command of ['npm run dev -- --port 3000', '`npm run dev`', 'npm run __dev__']) {
    const kept = preflight.pointOf('app', command);
    assert.equal(kept.fix, `Make ${command} start the app in the dev container.`);
    checks(kept);
  }
  const long = 'DEMO_'.repeat(100);
  const names = preflight.pointOf('signIn', long);
  assert.equal(names.text, 'The run could not sign in to the app: the workspace has no AGENT_ ' +
    'variable with a value for the sign-in variables of the demo scripts.');
  assert.equal(names.fix, P03_FIX);
  checks(names);
  const setup = preflight.pointOf('signInSetup', long);
  assert.equal(setup.text, 'The sign-in of the app failed with the values of the sign-in ' +
    'variables of the demo scripts set in the workspace\'s variables.');
  assert.equal(setup.fix, P03_SETUP_FIX);
  checks(setup);
  assert.equal(preflight.joined(['A']), 'A');
  assert.equal(preflight.joined(['A', 'B']), 'A and B');
  assert.equal(preflight.joined(['A', 'B', 'C']), 'A, B and C');
});

test('preflight: the preflight stops its runner within the call limit of 585 s', () => {
  // The runner stops its sign-ins at maxMs, and the preflight stops the runner STOP_MS later.
  const { CALL_MS } = require(path.join(SKILL, 'lib/budget.cjs'));
  const most = preflight.maxMs(cappedEnv());
  assert.equal(most, 570000);
  assert.equal(most + preflight.STOP_MS, CALL_MS);
  assert.equal(CALL_MS, 585000);
  // A longer cap of a shell call changes nothing, and a shorter one takes the place of 600 s. A
  // cap below the reserve leaves the least time, since 0 would be no limit for the runner.
  for (const [cap, left] of [[3600000, 570000], [600000, 570000], [120000, 90000], [20000, 1]]) {
    assert.equal(preflight.maxMs(cappedEnv(cap)), left, String(cap));
  }
});

test('preflight: the setups that type a variable count once, with their scenarios', () => {
  const other = [{ do: 'open', url: '/' }];
  const setups = signInSetups([script('scenario-1', SIGN_IN), script('scenario-2', other),
    script('scenario-3', SIGN_IN)]);
  assert.deepEqual(setups, [{ actions: SIGN_IN, names: ['DEMO_PASSWORD'],
    scenarios: ['scenario-1', 'scenario-3'] }]);
  assert.deepEqual(keyOf('Enter'), { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r',
    modifiers: 0 });
  assert.equal(keyOf('Control+a').modifiers, 2);
  assert.equal(keyOf('Hyper+a'), null);
});

// entry returns the entry of index.json for name of demo-script, with a version of each
// number of numbers, each [number, fields].
const entry = (name, numbers) => ({ type: 'demo-script', name, approved_version: null,
  newest_version: Math.max(0, ...numbers.filter(([, fields = {}]) => fields.cancelled !== true)
    .map(([number]) => number)) || null,
  versions: numbers.map(([number, fields = {}]) => ({ id: `av_${name}_${number}`, number,
    ...fields })) });

test('preflight: the demo scripts are the newest versions that index.json counts', () => {
  const { root } = checkout();
  const write = (name, number, data) => {
    const dir = path.join(root, 'demo-script', name, `v${number}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(data));
  };
  const index = (artifacts) => fs.writeFileSync(path.join(root, 'index.json'),
    JSON.stringify({ artifacts }));
  write('scenario-2', 1, script('scenario-2', []));
  write('scenario-10', 1, script('scenario-10', []));
  write('scenario-2', 2, script('scenario-2', SIGN_IN));
  index([entry('scenario-10', [[1]]), entry('scenario-2', [[1], [2]])]);
  const io = { cwd: tmp, home: process.env.HOME, plugin: OUTSIDE };
  const read = () => preflight.demoScripts(root, io)
    .map((one) => [one.scenario, one.setup.length]);
  assert.deepEqual(read(), [['scenario-2', 4], ['scenario-10', 0]]);
  // A leftover folder above the newest version of index.json is not read, and neither is
  // a folder of a name that index.json does not list.
  write('scenario-10', 7, script('scenario-10', SIGN_IN));
  write('scenario-4', 1, script('scenario-4', SIGN_IN));
  assert.deepEqual(read(), [['scenario-2', 4], ['scenario-10', 0]]);
  // A version of a cancelled run counts for nothing, and a withdrawn name is no scenario.
  index([entry('scenario-10', [[1], [7, { cancelled: true }]]),
    entry('scenario-2', [[1], [2], [3, { withdrawn: true }]])]);
  assert.deepEqual(read(), [['scenario-10', 0]]);
  // A store without the folder of the newest version that counts gets the pull line.
  index([entry('scenario-10', [[1]]), entry('scenario-2', [[1], [2], [3]])]);
  assert.throws(read, (error) => error.message === 'Run `qory artifact pull demo-script ' +
    '--version 3`, then check again.');
  index([entry('scenario-3', [[1]])]);
  write('scenario-3', 1, { scenario: 'scenario-3' });
  assert.throws(read,
    /^Error: Push a demo script of scenario-3 that passes its check, then pull it\.$/);
  assert.deepEqual(preflight.demoScripts(checkout().root, io), []);
});

test('preflight: a sign-in opens only the address of the app, and types nothing after another', async () => {
  const calls = [];
  const page = { outside: null,
    goto: async (url) => { calls.push(`goto ${url}`); },
    type: async (target) => { calls.push(`type ${target}`); },
    press: async (key) => { calls.push(`press ${key}`); },
    click: async () => {}, waitText: async () => {}, visible: async () => false,
    poll: async (check) => check(),
  };
  const options = { base: 'http://127.0.0.1:4100/', env: { DEMO_PASSWORD: 'parcel-blue-41' },
    actionMs: 100, signedInMs: 100 };
  for (const url of ['https://sign-in.example.com/', '//sign-in.example.com/form',
    'http://127.0.0.1:4101/sign-in', 'https://127.0.0.1:4100/', 'data:text/html,<form>']) {
    calls.length = 0;
    const done = await replay.signIn(page, [{ do: 'open', url }, ...SIGN_IN.slice(1)], options);
    assert.equal(done.ok, false, url);
    assert.match(done.why, new RegExp('^action 1 \\(open .*\\) failed: the address is ' +
      'outside the app, whose origin is http://127\\.0\\.0\\.1:4100$'));
    assert.equal(done.outside, url.startsWith('data:') ? 'data:'
      : new URL(url, options.base).origin, url);
    assert.deepEqual(calls, [], url);
  }
  // Once the page has failed a load of another origin, the next action fails, and no later
  // action types.
  calls.length = 0;
  const left = { ...page, click: async () => { left.outside = 'https://sign-in.example.com'; } };
  const stopped = await replay.signIn(left, [{ do: 'open', url: '/sign-in' },
    { do: 'click', target: '#go' }, ...SIGN_IN.slice(1)], options);
  assert.deepEqual(stopped, { ok: false, why: 'action 3 (type into #email) failed: the page ' +
    'opened https://sign-in.example.com, outside the app',
  outside: 'https://sign-in.example.com' });
  assert.deepEqual(calls, ['goto http://127.0.0.1:4100/sign-in']);
  // An open of the app, by a path or by its whole address, passes.
  calls.length = 0;
  const passed = await replay.signIn(page, [...SIGN_IN,
    { do: 'open', url: 'http://127.0.0.1:4100/orders' }], options);
  assert.deepEqual(passed, { ok: true, why: null, outside: null });
  assert.deepEqual(calls, ['goto http://127.0.0.1:4100/sign-in', 'type #email',
    'type #password', 'press Enter', 'goto http://127.0.0.1:4100/orders']);
});

test('replay: a picture that the disk does not take ends the run, and is no failure of the action', async () => {
  // Catches: a full disk that Verify returns to Build as a fault of the app.
  const failing = (error) => ({ outside: null, locate: async () => {}, quiet: async () => true,
    click: async () => {}, before: async () => { throw error; } });
  const clicks = [{ do: 'click', target: 'text=A' }, { do: 'click', target: 'text=B' }];
  const run = (error) => replay.replay(failing(error), clicks, { base: 'http://127.0.0.1:4100/' });
  for (const code of ['ENOSPC', 'EIO', 'EDQUOT', 'EROFS', 'EFBIG']) {
    await assert.rejects(run(Object.assign(new Error(`${code}: write`), { code })), { code });
  }
  const { failure } = await run(new Error('Target closed'));
  assert.equal(failure.words, 'action 2 (click text=B) failed: Target closed');
});

// signIn runs the preflight on the app with the setup of the demo scripts, with the value of
// DEMO_PASSWORD, or none when value is undefined, and the variables of more. The other origin
// of the app listens on the port other, and its log of requests is the file otherLog.
async function signIn(setup, value, more = {}) {
  const here = checkout();
  const port = await freePort();
  const other = await freePort();
  const otherLog = path.join(here.dir, 'other.log');
  fs.writeFileSync(otherLog, '');
  const env = { APP_PORT: String(port), APP_SECRET: 'parcel-blue-41',
    OTHER_PORT: String(other),
    OTHER_LOG: otherLog, ...more };
  if (value !== undefined) env.DEMO_PASSWORD = value;
  else env.DEMO_PASSWORD = '';
  const done = run(here, { serve: { command: 'node app/server.cjs',
    url: `http://127.0.0.1:${port}/`, cwd: here.dir },
  scripts: [script('scenario-1', setup), script('scenario-2', setup)] },
  { browsers: [BROWSER], env, startMs: 10000, actionMs: 3000, signedInMs: 3000,
    browserMs: BROWSER_MS });
  if (done.findings.some((one) => one.includes('the app did not start'))) {
    const log = path.join(here.root, '.reports', 'preflight', 'serve.log');
    assert.fail(`${done.findings.join('\n')}\nserve.log:\n` +
      (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : 'none'));
  }
  return { here, done, port, other, otherLog };
}

// alive reports whether the process pid still runs: on Linux, a process that ended and that
// nothing reaps, state Z in /proc/<pid>/stat, does not.
const alive = (pid) => {
  try {
    process.kill(pid, 0);
  } catch (error) {
    return error.code === 'EPERM';
  }
  try {
    return !/^\d+ \(.*\) Z /.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8'));
  } catch {
    return true;
  }
};

// isFree resolves to whether nothing listens on port of 127.0.0.1.
function isFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

test('preflight: a sign-in with the right value passes', { skip: NO_BROWSER }, async () => {
  const { done } = await signIn(SIGN_IN, 'parcel-blue-41');
  assert.deepEqual(done.findings, []);
  assert.equal(done.last, 'Checked the browser, the app and the sign-in: each part is there.');
  const waited = await signIn([...SIGN_IN, { do: 'wait', text: 'Order 1042' }],
    'parcel-blue-41');
  assert.equal(waited.done.status, 0, waited.done.findings.join('\n'));
});

test('preflight: a sign-in with a wrong value writes the point of the sign-in', { skip: NO_BROWSER }, async () => {
  const { here, done } = await signIn(SIGN_IN, 'wrong-value-7');
  assert.equal(done.status, 1);
  const [first, why, fix] = done.findings[0].split('\n');
  assert.equal(first, 'End the session with points.json: the sign-in to the app failed.');
  assert.equal(why, 'The sign-in of scenario-1 and scenario-2 failed: the page still showed a ' +
    'field that a variable was typed into 3 s after the last action.');
  assert.equal(fix, `The fix of its point: ${P03_SETUP_FIX}`);
  assert.equal(done.findings[0].split('\n').at(-1), 'Kind: setup');
  assert.deepEqual(points(here.root), [{ text: p03SetupText('DEMO_PASSWORD'),
    action: 'run_again', fix: P03_SETUP_FIX }]);
  assert.equal(call(['check', 'points', path.join(here.root, 'points.json')],
    { cwd: here.dir }).status, 0);
  // A wait that never shows its text fails too.
  const waited = await signIn([...SIGN_IN, { do: 'wait', text: 'Order 1042',
    timeout_ms: 2000 }], 'wrong-value-7');
  assert.match(waited.done.findings[0].split('\n')[1],
    /: action 5 \(wait for a text\) failed: the page showed no such text within 2 s\.$/);
});

test('preflight: a sign-in with no value, or a target that is not there, fails with the names', { skip: NO_BROWSER }, async () => {
  const { here, done } = await signIn(SIGN_IN, undefined);
  assert.match(done.findings[0].split('\n')[1],
    /: action 3 \(type into #password\) failed: the variable DEMO_PASSWORD has no value\.$/);
  assert.equal(points(here.root)[0].text, p03Text('DEMO_PASSWORD'));
  assert.equal(done.findings[0].split('\n').at(-1), 'Kind: outside');
  const setup = [...SIGN_IN.slice(0, 2), { do: 'type', target: '#pin', variable: 'DEMO_PIN' },
    ...SIGN_IN.slice(2)];
  const missing = await signIn(setup, 'parcel-blue-41', { DEMO_PIN: '4410' });
  assert.match(missing.done.findings[0].split('\n')[1],
    /: action 3 \(type into #pin\) failed: no element of the target showed within 3 s\.$/);
  assert.equal(points(missing.here.root)[0].text,
    p03SetupText('DEMO_PIN and DEMO_PASSWORD'));
});

// outsidePoint returns the point of a sign-in that loads a page of origin, outside the app at
// address.
const outsidePoint = (address, origin) => ({
  text: `The sign-in of the app at ${address} opens ${origin}, and the run may open only the ` +
    'app\'s pages.',
  action: 'run_again',
  fix: `Make the app's sign-in work in the dev container without leaving ${address}.`,
});

// The fix of the key stop that the tests of runScript pass, as film passes it.
const KEY_FIX = 'Remove the key from the demo scripts, then run film scenario-1 again.';

// runScript runs a demo script whose setup is SIGN_IN and whose first step has actions, with the
// value of DEMO_PASSWORD, on the app, as demo run does.
async function runSteps(actions, value) {
  const here = checkout();
  const port = await freePort();
  const env = { ...process.env, APP_PORT: String(port), APP_SECRET: 'parcel-blue-41',
    DEMO_PASSWORD: value };
  const io = { cwd: here.dir, home: process.env.HOME, plugin: OUTSIDE, env,
    preflight: { browsers: [BROWSER], startMs: 10000, actionMs: 3000, signedInMs: 3000,
      browserMs: BROWSER_MS } };
  const one = script('scenario-1', SIGN_IN);
  one.steps = actions.map((list, place) => ({ step: place + 1, title: 'Step.', expected: 'Seen.',
    actions: list }));
  return preflight.runScript(io, here.root, { serve: { command: 'node app/server.cjs',
    url: `http://127.0.0.1:${port}/`, cwd: here.dir }, script: one, keyFix: KEY_FIX,
    replay: RUNNER });
}

test('runScript: a script whose setup and steps pass runs once and passes',
  { skip: NO_BROWSER }, async () => {
  const got = await runSteps([[{ do: 'wait', text: 'Order 1042' }]], 'parcel-blue-41');
  assert.deepEqual(got.run, { ok: true, step: null, why: null, outside: null });
});

test('runScript: a step that fails ends the run with its number, and a failed sign-in is step 0',
  { skip: NO_BROWSER }, async () => {
  const late = await runSteps([[{ do: 'wait', text: 'Order 1042' }],
    [{ do: 'click', target: '#nothing' }]], 'parcel-blue-41');
  assert.equal(late.run.ok, false);
  assert.equal(late.run.step, 2);
  assert.match(late.run.why, /^action 1 \(click #nothing\) failed: /);
  const wrong = await runSteps([[{ do: 'wait', text: 'Order 1042' }]], 'wrong-value-7');
  assert.equal(wrong.run.ok, false);
  assert.equal(wrong.run.step, 0);
});

test('runScript: with no browser on the machine, the runner starts no app and returns missing',
  () => {
    const here = checkout();
    const io = { cwd: here.dir, home: process.env.HOME, plugin: OUTSIDE, env: process.env,
      preflight: { browsers: [path.join(tmp, 'no-browser')] } };
    const started = path.join(here.dir, 'started');
    const given = { serve: { command: `touch ${started}`, url: 'http://127.0.0.1:9/',
      cwd: here.dir }, script: script('scenario-1', SIGN_IN), replay: RUNNER };
    const got = preflight.runScript(io, here.root, { ...given, keyFix: KEY_FIX });
    assert.deepEqual(got, { missing: { part: 'the browser',
      first: 'End the session with points.json: the dev container has no browser.',
      why: 'No browser such as /usr/bin/chromium exists on this machine.',
      text: P01.text, fix: P01.fix } });
    assert.equal(fs.existsSync(started), false);
  });

test('runScript: with no runner injected, it starts the replay program of the call', () => {
  const here = checkout();
  const program = path.join(tmp, 'replay-program.cjs');
  fs.writeFileSync(program, `const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
const result = { app: { started: true, ran: true, why: null }, signIns: [],
  runs: [{ ok: true, step: null, why: spec.serve.command, outside: null }], unfinished: null };
fs.writeFileSync(spec.resultFile, JSON.stringify(result) + '\\n', { flag: 'wx' });
`);
  const io = { cwd: here.dir, home: process.env.HOME, plugin: OUTSIDE, env: process.env };
  const got = preflight.runScript(io, here.root, { serve: { command: 'the-app', url: null,
    cwd: here.dir }, script: script('scenario-1', SIGN_IN), keyFix: KEY_FIX, replay: program });
  assert.deepEqual(got.run, { ok: true, step: null, why: 'the-app', outside: null });
});

test('runScript: a call without keyFix throws an Error that names keyFix', () => {
  const here = checkout();
  const io = { cwd: here.dir, home: process.env.HOME, plugin: PLUGIN, env: process.env,
    preflight: { browsers: [path.join(tmp, 'no-browser')] } };
  const given = { serve: { command: 'true', url: 'http://127.0.0.1:9/', cwd: here.dir },
    script: script('scenario-1', SIGN_IN) };
  for (const keyFix of [undefined, '']) {
    assert.throws(() => preflight.runScript(io, here.root, { ...given, keyFix }),
      (error) => error.constructor === Error && error.message === 'runScript needs keyFix');
  }
});

test('preflight: a sign-in that opens another site writes the point of the page outside the app', { skip: NO_BROWSER }, async () => {
  const { here, done, port } = await signIn([{ do: 'open', url: 'https://sign-in.example.com/' },
    ...SIGN_IN.slice(1)], 'parcel-blue-41');
  assert.equal(done.status, 1);
  const [first, why, fix] = done.findings[0].split('\n');
  assert.equal(first, 'End the session with points.json: the sign-in opened a page outside the ' +
    'app.');
  assert.equal(why, 'The sign-in of scenario-1 and scenario-2 failed: action 1 (open ' +
    'https://sign-in.example.com/) failed: the address is outside the app, whose origin is ' +
    `http://127.0.0.1:${port}.`);
  const address = `http://127.0.0.1:${port}/`;
  assert.equal(fix,
    `The fix of its point: ${outsidePoint(address, 'https://sign-in.example.com').fix}`);
  assert.deepEqual(points(here.root), [outsidePoint(address, 'https://sign-in.example.com')]);
  const checked = call(['check', 'points', path.join(here.root, 'points.json')], { cwd: here.dir });
  assert.equal(checked.status, 0, checked.out);
});

test('preflight: a redirect, a link or a frame to another origin loads nothing there, and types nothing', { skip: NO_BROWSER }, async () => {
  for (const [setup, action] of [
    [[{ do: 'open', url: '/away' }, ...SIGN_IN.slice(1)], 'action 1 (open /away)'],
    [[{ do: 'open', url: '/link' }, { do: 'click', target: '#go' }, ...SIGN_IN.slice(1)],
      'action 3 (type into #email)'],
    [[{ do: 'open', url: '/framed' }, ...SIGN_IN.slice(1)], 'action 2 (type into #email)'],
  ]) {
    const { here, done, port, other, otherLog } = await signIn(setup, 'parcel-blue-41');
    const words = setup[0].url;
    assert.equal(done.status, 1, words);
    assert.equal(done.findings.length, 1, done.findings.join('\n'));
    const origin = `http://127.0.0.1:${other}`;
    assert.equal(done.findings[0].split('\n')[1], 'The sign-in of scenario-1 and scenario-2 ' +
      `failed: ${action} failed: the page opened ${origin}, outside the app.`, words);
    assert.deepEqual(points(here.root), [outsidePoint(`http://127.0.0.1:${port}/`, origin)], words);
    // The browser sent no request to the other origin, so no value of a variable went there.
    assert.equal(fs.readFileSync(otherLog, 'utf8'), '', words);
    assert.equal(await isFree(port), true, words);
  }
});

test('preflight: a sign-in that opens a new window of another origin writes the point of the page outside the app', { skip: NO_BROWSER }, async () => {
  const { here, done, port, other, otherLog } = await signIn([{ do: 'open', url: '/popup' },
    ...SIGN_IN.slice(1)], 'parcel-blue-41');
  assert.equal(done.status, 1);
  const origin = `http://127.0.0.1:${other}`;
  assert.equal(done.findings[0].split('\n')[1], 'The sign-in of scenario-1 and scenario-2 ' +
    `failed: the page opened ${origin}, outside the app, after the last action.`);
  assert.deepEqual(points(here.root), [outsidePoint(`http://127.0.0.1:${port}/`, origin)]);
  assert.equal(fs.readFileSync(otherLog, 'utf8'), '');
  assert.equal(await isFree(port), true);
});

test('preflight: a new window of the app closes too, and its point has the text of a closed window', { skip: NO_BROWSER }, async () => {
  // A typed value that is part of the words "a new window" leaves those words as they are.
  for (const value of ['parcel-blue-41', 'window']) {
    const { here, done, port } = await signIn([{ do: 'open', url: '/popup-same' },
      ...SIGN_IN.slice(1)], value);
    assert.equal(done.status, 1, value);
    assert.match(done.findings[0].split('\n')[1],
      /the page opened a new window, outside the app/, value);
    const address = `http://127.0.0.1:${port}/`;
    assert.deepEqual(points(here.root), [{
      text: `The app at ${address} opens a new window during sign-in, and the run closed it: ` +
        'a run uses one window.',
      action: 'run_again',
      fix: outsidePoint(address, 'a new window').fix,
    }], value);
    const checked = call(['check', 'points', path.join(here.root, 'points.json')],
      { cwd: here.dir });
    assert.equal(checked.status, 0, checked.out);
  }
});

test('preflight: an outside origin that contains a typed value is another origin in the point and the finding', { skip: NO_BROWSER }, async () => {
  const value = 'Parcel-Blue-41';
  const { here, done, port, otherLog } = await signIn([{ do: 'open', url: '/leak' },
    ...SIGN_IN.slice(1)], value);
  assert.equal(done.status, 1);
  assert.equal(done.findings.length, 1, done.findings.join('\n'));
  assert.match(done.findings[0].split('\n')[1], /the page opened another origin, outside the /);
  assert.deepEqual(points(here.root), [outsidePoint(`http://127.0.0.1:${port}/`,
    'another origin')]);
  const printed = [...done.findings, done.last].join('\n').toLowerCase();
  assert.equal(printed.includes(value.toLowerCase()), false, printed);
  const file = fs.readFileSync(path.join(here.root, 'points.json'), 'utf8').toLowerCase();
  assert.equal(file.includes(value.toLowerCase()), false, file);
  assert.equal(fs.readFileSync(otherLog, 'utf8'), '');
  assert.equal(call(['check', 'points', path.join(here.root, 'points.json')],
    { cwd: here.dir }).status, 0);
});

test('browser: a failed action shows no value of a variable, and none of the characters that a shell reads', { skip: NO_BROWSER }, async () => {
  // Catches: a value of a variable in the label of what covers the target, or in the path of a
  // request, also when only its first part is within the cut.
  const value = 'Parcel Blue/41';
  await paged((req, res) => {
    if (req.url.startsWith('/api')) return;
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><input id="name"><div style="position:relative;width:200px">
      <button id="under">under</button><p id="over" style="position:absolute;inset:0;margin:0">
      </p></div>`);
  }, async (page, origin) => {
    page.loadMs = 100;
    const failed = async (label, api) => {
      await page.goto(`${origin}/`);
      await page.evaluate(`over.textContent = ${JSON.stringify(label)}; void fetch('${api}')`);
      const error = await page.click('#under', 300).catch((one) => one);
      return error.message.replace(/ for \d+ s$/, '');
    };
    const covered = 'the element of the target is covered by <p>';
    const words = 'Say "hi" to `me`\n$(n\u200bow) \\o/';
    assert.equal(await failed(words, '/api/$(id)/a'), `${covered} (Say hi to me (now) o/) after ` +
      '0.3 s, and the app had not answered GET /api/(id)/a');
    // A text that the script types stands in the script, so it hides nothing.
    await page.goto(`${origin}/`);
    await page.type('#name', '2', 1000);
    assert.equal(await failed('2 items in the cart', '/api/v2/orders'), `${covered} (2 items in ` +
      'the cart) after 0.3 s, and the app had not answered GET /api/v2/orders');
    page.values = [value];
    for (const [label, api] of [[`Hello ${value}`, `/api/${encodeURIComponent(value)}`],
      [`${'long '.repeat(6)}  PARCEL\n blue/41`, `/api/${'x'.repeat(85)}/parcel%20blue%2f41`],
      [value, '/api/Parcel+Blue%2F41']]) {
      assert.equal(await failed(label, api),
        `${covered} after 0.3 s, and the app had not answered a request`);
    }
  });
});

test('preflight: the reason of a sign-in shows no value of a variable that it does not type', { skip: NO_BROWSER }, async () => {
  // Catches: a value that the app shows before a script types it, or that another sign-in typed.
  const here = checkout();
  const port = await freePort();
  const app = path.join(here.dir, 'greets.cjs');
  fs.writeFileSync(app, `require('node:http').createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end('<div style="position:relative;width:200px"><button id="go">go</button><p style=' +
      '"position:absolute;inset:0;margin:0">Hello Parcel-Blue-41</p></div>');
  }).listen(${port}, '127.0.0.1');`);
  const spec = appSpec(here, port, port, { browsers: [BROWSER], browserMs: BROWSER_MS,
    typed: ['SHOP_OWNER'], setups: [{ names: [], actions: [{ do: 'open', url: '/' },
      { do: 'click', target: '#go' }] }] });
  spec.serve.command = `node ${app}`;
  const ran = await runner(spec, { env: { SHOP_OWNER: 'parcel-blue-41' } });
  assert.equal(JSON.parse(ran.out).signIns[0].why, 'action 2 (click #go) failed: the element of ' +
    'the target is covered by <p> after 1 s');
});

test('preflight: a data: address keeps data: as the origin in the point', { skip: NO_BROWSER }, async () => {
  const { here, done, port } = await signIn([{ do: 'open', url: 'data:text/html,<p>Sign in</p>' },
    ...SIGN_IN.slice(1)], 'parcel-blue-41');
  assert.equal(done.status, 1);
  assert.deepEqual(points(here.root), [outsidePoint(`http://127.0.0.1:${port}/`, 'data:')]);
  const checked = call(['check', 'points', path.join(here.root, 'points.json')],
    { cwd: here.dir });
  assert.equal(checked.status, 0, checked.out);
});

test('preflight: an alert of the app does not stop the sign-in', { skip: NO_BROWSER }, async () => {
  const started = Date.now();
  const { done } = await signIn([{ do: 'open', url: '/alert' }, ...SIGN_IN.slice(1)],
    'parcel-blue-41');
  assert.deepEqual(done.findings, []);
  assert.ok(Date.now() - started < 30000);
});

test('preflight: the replay types only into the element of the target', { skip: NO_BROWSER }, async () => {
  const { done } = await signIn([{ do: 'open', url: '/orders' },
    { do: 'type', target: 'h1', variable: 'DEMO_PASSWORD' }], 'parcel-blue-41');
  assert.match(done.findings[0].split('\n')[1], new RegExp(': action 2 \\(type into h1\\) ' +
    'failed: the focus is not in the element of the target\\.$'));
});

const RUNNER = path.join(SKILL, 'lib/preflight-run.cjs');

// runner starts lib/preflight-run.cjs with spec, and resolves to { status, signal, out }; after
// ms, when given, it sends the runner SIGTERM.
function runner(spec, { ms, env = {} } = {}) {
  return new Promise((resolve) => {
    const child = childProcess.spawn(process.execPath, [RUNNER],
      { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...env } });
    let out = '';
    child.stdout.on('data', (data) => { out += data; });
    child.stderr.on('data', () => {});
    child.stdin.end(JSON.stringify(spec));
    if (ms) setTimeout(() => child.kill('SIGTERM'), ms);
    child.on('close', (status, signal) => resolve({ status, signal, out }));
  });
}

// listening starts a server of another process on port, which returns ok to each request, and
// resolves to that process once it listens.
function listening(port) {
  return new Promise((resolve) => {
    const child = childProcess.spawn(process.execPath, ['-e', 'require("http").createServer(' +
      `(q, r) => r.end("ok")).listen(${port}, "127.0.0.1", () => console.log("ready"))`],
    { stdio: ['ignore', 'pipe', 'ignore'] });
    child.stdout.once('data', () => resolve(child));
  });
}

test('preflight: another process at the address of the app counts as an app that did not start', async () => {
  const here = checkout();
  const port = await freePort();
  const other = await listening(port);
  try {
    const url = `http://127.0.0.1:${port}/`;
    const done = run(here, { serve: { command: 'echo started > started.txt', url,
      cwd: here.dir } }, { browsers: [process.execPath] });
    assert.equal(done.status, 1);
    assert.equal(done.findings[0].split('\n')[1], `another process already returns a response ` +
      `at ${url}, so the run did not start the serve command.`);
    assert.equal(points(here.root)[0].text, P02_TEXT);
    assert.equal(fs.existsSync(path.join(here.dir, 'started.txt')), false);
  } finally {
    other.kill('SIGKILL');
  }
});

test('preflight: a command that starts the app in the background and exits 0 passes, and the app stops after', async () => {
  const here = checkout();
  const port = await freePort();
  const done = run(here, { serve: { command: 'node app/server.cjs > /dev/null 2>&1 &',
    url: `http://127.0.0.1:${port}/`, cwd: here.dir } },
  { browsers: [process.execPath], env: { APP_PORT: String(port) } });
  assert.deepEqual(done.findings, []);
  assert.equal(await isFree(port), true);
});

test('preflight: serve gets every variable but the credentials and typed ones', async () => {
  const { runKey } = require(path.join(SKILL, 'lib/secrets.cjs'));
  const here = checkout();
  const port = await freePort();
  const names = path.join(here.dir, 'names.json');
  // The serve command writes the names of its environment, then starts the app. A setup of a
  // demo script types DEMO_PASSWORD; with no browser, the runner replays no setup.
  const spec = appSpec(here, port, port,
    { setups: [{ actions: SIGN_IN, names: ['DEMO_PASSWORD'] }] });
  spec.serve.command = `node -e 'require("fs").writeFileSync(${JSON.stringify(names)}, ` +
    `JSON.stringify(Object.keys(process.env)))'; ${spec.serve.command}`;
  // A name of the credential list of the run, such as ACME_HOST of ACME_*, does not reach the
  // app. A name of a secret that no list has, such as one of a cloud vendor, reaches it.
  spec.credentials = [...runLists.FLOOR, 'ACME_*'];
  const keys = { GITHUB_TOKEN: 'ghp_fake-value-0001', GH_TOKEN: 'fake-value-0002',
    QORY_RUN_KEY: 'fake-value-0003', ANTHROPIC_API_KEY: 'fake-value-0004',
    GITLAB_TOKEN: 'fake-value-0005', ACME_HOST: 'fake-value-0010' };
  const passed = { AWS_SECRET_ACCESS_KEY: 'fake-value-0006', AWS_SESSION_TOKEN: 'fake-value-0007',
    GOOGLE_APPLICATION_CREDENTIALS: '/tmp/fake-0008.json', APP_SECRET: 'fake-value-0009',
    DATABASE_PASSWORD: 'fake-value-0012' };
  const ran = await runner(spec, { env: { ...keys, ...passed, DEMO_PASSWORD: 'parcel-blue-41',
    APP_NOTE: 'plain' } });
  assert.equal(ran.status, 0);
  assert.equal(JSON.parse(ran.out).app.started, true, ran.out);
  const given = JSON.parse(fs.readFileSync(names, 'utf8'));
  // A variable of the workspace that no setup types reaches the app.
  for (const name of ['APP_NOTE', 'PATH', 'QORY_CHECK_MARK', ...Object.keys(passed)]) {
    assert.ok(given.includes(name), name);
  }
  for (const name of ['DEMO_PASSWORD', ...Object.keys(keys)]) {
    assert.equal(given.includes(name), false, name);
  }
  // The mark of lib/supervise.cjs is the one name of qory, which the runner sets.
  assert.deepEqual(given.filter(runKey), ['QORY_CHECK_MARK']);
  assert.equal(await isFree(port), true);
});

test('preflight: serve gets no variable that marks an agent', async () => {
  const agent = Object.values(JSON.parse(fs.readFileSync(path.join(SKILL,
    'agent-variables.json'), 'utf8'))).flat();
  const here = checkout();
  const port = await freePort();
  const names = path.join(here.dir, 'names.json');
  const spec = appSpec(here, port, port);
  spec.serve.command = `node -e 'require("fs").writeFileSync(${JSON.stringify(names)}, ` +
    `JSON.stringify(Object.keys(process.env)))'; ${spec.serve.command}`;
  const ran = await runner(spec, { env: { ...Object.fromEntries(agent.map((name) => [name, '1'])),
    CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1', APP_NOTE: 'plain' } });
  assert.equal(ran.status, 0);
  assert.equal(JSON.parse(ran.out).app.started, true, ran.out);
  const given = JSON.parse(fs.readFileSync(names, 'utf8'));
  assert.deepEqual(agent.filter((name) => given.includes(name)), []);
  assert.ok(['APP_NOTE', 'CLAUDE_CODE_DISABLE_BACKGROUND_TASKS'].every((name) =>
    given.includes(name)));
  assert.equal(await isFree(port), true);
});

test('preflight: the serve command gets no variable that a step of a demo script types', async () => {
  const here = checkout();
  const port = await freePort();
  const names = path.join(here.dir, 'names.json');
  // The setup types no variable, so no sign-in runs; a step types DEMO_CODE.
  const typed = { ...script('scenario-1', [{ do: 'open', url: '/sign-in' }]),
    steps: [{ step: 1, title: 'Enter the code.', expected: 'The order shows.',
      actions: [{ do: 'type', target: '#code', variable: 'DEMO_CODE' }] }] };
  const done = run(here, { serve: { command: `node -e 'require("fs").writeFileSync(` +
    `${JSON.stringify(names)}, JSON.stringify(Object.keys(process.env)))'; node app/server.cjs`,
  url: `http://127.0.0.1:${port}/`, cwd: here.dir }, scripts: [typed] },
  { browsers: [process.execPath], env: { APP_PORT: String(port), DEMO_CODE: 'fake-code-4711',
    APP_NOTE: 'plain' } });
  assert.deepEqual(done.findings, []);
  const given = JSON.parse(fs.readFileSync(names, 'utf8'));
  assert.equal(given.includes('DEMO_CODE'), false);
  assert.ok(given.includes('APP_NOTE'));
  assert.equal(await isFree(port), true);
});

// servedNames runs the preflight with APP_SECRET set and the members of qory in inputs.json,
// and returns the names of the environment of the serve command. With rows, the home has the
// module vendor, whose credential-variables.json lists rows.
async function servedNames(qory, rows = null) {
  const here = checkout();
  const port = await freePort();
  const names = path.join(here.dir, 'names.json');
  const home = harnessHome(qory);
  const plugin = pluginIn(home);
  if (rows) {
    fs.mkdirSync(path.join(home, 'modules', 'vendor'));
    fs.writeFileSync(path.join(home, 'modules', 'vendor', 'credential-variables.json'),
      JSON.stringify({ credential_variables: rows }));
  }
  const done = run(here, { serve: { command: `node -e 'require("fs").writeFileSync(` +
    `${JSON.stringify(names)}, JSON.stringify(Object.keys(process.env)))'; node app/server.cjs`,
  url: `http://127.0.0.1:${port}/`, cwd: here.dir },
  scripts: [script('scenario-1', [{ do: 'open', url: '/sign-in' }])] },
  { browsers: [process.execPath], plugin,
    env: { APP_PORT: String(port), APP_SECRET: 'fake-value-0011' } });
  assert.deepEqual(done.findings, []);
  assert.equal(await isFree(port), true);
  return JSON.parse(fs.readFileSync(names, 'utf8'));
}

test('preflight: serve gets a name of a secret with no list in inputs.json', async () => {
  assert.ok((await servedNames({})).includes('APP_SECRET'));
});

test('preflight: a name of qory.credential_variables does not reach the app', async () => {
  assert.equal((await servedNames({ credential_variables: ['APP_SECRET'] }))
    .includes('APP_SECRET'), false);
});

test('preflight: a name that a module lists does not reach the app', async () => {
  // The exact name: the prefix APP_* would also keep APP_PORT from the app. qory writes
  // qory.credential_variables in every run: [] or the names of the runtime, which add to the
  // module rows.
  for (const list of [[], ['ANTHROPIC_API_KEY']]) {
    const given = await servedNames({ credential_variables: list }, ['APP_SECRET']);
    assert.equal(given.includes('APP_SECRET'), false, JSON.stringify(list));
  }
});

test('preflight: qory.run_secret_names is not read, even with the entry *', async () => {
  // servedNames requires no finding, so a reader of the member would stop the preflight.
  assert.ok((await servedNames({ run_secret_names: ['*'] })).includes('APP_SECRET'));
});

test('preflight: a FIFO or a symbolic link at the log of the serve command is replaced by a new file', async () => {
  for (const kind of ['fifo', 'link']) {
    const here = checkout();
    const port = await freePort();
    const log = path.join(here.root, '.reports', 'preflight', 'serve.log');
    fs.mkdirSync(path.dirname(log), { recursive: true });
    const target = path.join(here.dir, 'kept.txt');
    if (kind === 'fifo') {
      assert.equal(childProcess.spawnSync('mkfifo', [log]).status, 0);
    } else {
      fs.writeFileSync(target, 'kept\n');
      fs.symlinkSync(target, log);
    }
    const started = Date.now();
    const done = run(here, { serve: { command: 'echo serving; node app/server.cjs',
      url: `http://127.0.0.1:${port}/`, cwd: here.dir } },
    { browsers: [process.execPath], env: { APP_PORT: String(port) } });
    assert.deepEqual(done.findings, [], kind);
    assert.ok(Date.now() - started < 10000, kind);
    assert.equal(fs.lstatSync(log).isFile(), true, kind);
    assert.equal(fs.readFileSync(log, 'utf8'), 'serving\n', kind);
    if (kind === 'link') assert.equal(fs.readFileSync(target, 'utf8'), 'kept\n');
    assert.equal(await isFree(port), true, kind);
  }
});

// A process that leaves the group of the serve command: it starts ESCAPED in a new session,
// writes its pid to FAKE_PID, and writes an entry of it to the folder FAKE_PROC, as
// /proc/<pid>/environ shows it on Linux. Then it starts the app.
const ESCAPED = `
const fs = require('fs');
const path = require('path');
const child = require('child_process').spawn(process.execPath,
  ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
child.unref();
fs.writeFileSync(process.env.FAKE_PID, String(child.pid));
fs.mkdirSync(path.join(process.env.FAKE_PROC, String(child.pid)), { recursive: true });
fs.writeFileSync(path.join(process.env.FAKE_PROC, String(child.pid), 'environ'),
  'PATH=/bin\\0QORY_CHECK_MARK=' + process.env.QORY_CHECK_MARK + '\\0');
require('./server.cjs');
`;

test('preflight: a process of the serve command that leaves its group stops with the app', async () => {
  const here = checkout();
  fs.writeFileSync(path.join(here.dir, 'app', 'escape.cjs'), ESCAPED);
  const port = await freePort();
  const fake = path.join(here.dir, 'proc');
  fs.mkdirSync(fake);
  const pidFile = path.join(here.dir, 'pid');
  let pid = null;
  try {
    const done = run(here, { serve: { command: 'node app/escape.cjs',
      url: `http://127.0.0.1:${port}/`, cwd: here.dir } },
    { browsers: [process.execPath], env: { APP_PORT: String(port), FAKE_PROC: fake,
      FAKE_PID: pidFile }, proc: process.platform === 'linux' ? undefined : fake });
    assert.deepEqual(done.findings, []);
    pid = Number(fs.readFileSync(pidFile, 'utf8'));
    const until = Date.now() + 2000;
    while (alive(pid) && Date.now() < until) { /* wait for the process to end */ }
    assert.equal(alive(pid), false, 'a process that left the group outlived the app');
  } finally {
    if (pid && alive(pid)) process.kill(pid, 'SIGKILL');
  }
});

// app returns the spec of the runner for the app of a checkout at port, which waits at the
// address of the port wait, with the browser and setups.
function appSpec(here, port, wait, more = {}) {
  return { serve: { command: `APP_PORT=${port} node app/server.cjs`,
    url: `http://127.0.0.1:${wait}/`, cwd: here.dir, log: path.join(here.dir, 'serve.log') },
  browsers: [], setups: [], startMs: 60000, actionMs: 1000, signedInMs: 1000,
  limitMs: 60000, ...more };
}

test('preflight: SIGTERM while the runner waits for the app stops the app', async () => {
  const here = checkout();
  const port = await freePort();
  // The app listens on a port other than the address, so the runner keeps waiting.
  const ran = await runner(appSpec(here, port, await freePort()), { ms: 1500 });
  assert.equal(ran.status, 1);
  assert.equal(ran.out, '');
  assert.equal(await isFree(port), true);
});

test('preflight: a serve command gets 12 s to stop after SIGTERM, more than Docker gives a container', async () => {
  const here = checkout();
  const port = await freePort();
  // The command writes its mark 10.1 s after SIGTERM: past Docker's stop timeout of 10 s,
  // and 1.9 s before the SIGKILL.
  const spec = appSpec(here, port, port);
  spec.serve.command = `trap 'sleep 10.1; echo stopped > stopped.txt; exit 0' TERM; ` +
    `${spec.serve.command} & wait`;
  const ran = await runner(spec);
  assert.equal(ran.status, 0);
  assert.equal(JSON.parse(ran.out).app.started, true);
  assert.equal(fs.readFileSync(path.join(here.dir, 'stopped.txt'), 'utf8'), 'stopped\n');
});

// until resolves once check returns true, or rejects after ms.
async function until(check, ms, why) {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(why);
    await new Promise((resolve) => { setTimeout(resolve, 100); });
  }
}

test('preflight: a runner whose parent ends stops the app and exits', async () => {
  const here = checkout();
  const port = await freePort();
  // The runner waits at another address, so it runs until its parent ends. The shell of the
  // serve command writes the pid of its parent, the runner.
  const spec = appSpec(here, port, await freePort());
  spec.serve.command = `echo $PPID > runner.pid; ${spec.serve.command}`;
  const parentFile = path.join(here.dir, 'parent.cjs');
  fs.writeFileSync(parentFile, `require('child_process').spawnSync(process.execPath, ` +
    `[${JSON.stringify(RUNNER)}], { input: ${JSON.stringify(JSON.stringify(spec))}, ` +
    'stdio: ["pipe", "ignore", "ignore"] });\n');
  const parent = childProcess.spawn(process.execPath, [parentFile], { stdio: 'ignore' });
  let pid = null;
  try {
    await until(async () => !(await isFree(port)), 10000, 'the app did not start');
    pid = Number(fs.readFileSync(path.join(here.dir, 'runner.pid'), 'utf8'));
    parent.kill('SIGTERM');
    await until(async () => !alive(pid) && await isFree(port), 3000,
      'the runner or the app outlived the parent');
  } finally {
    parent.kill('SIGKILL');
    if (pid && alive(pid)) process.kill(pid, 'SIGKILL');
  }
});

test('preflight: a runner whose parent ends stops its browser and removes its folder', { skip: NO_BROWSER }, async () => {
  const here = checkout();
  const port = await freePort();
  const folder = path.join(here.dir, 'tmp');
  fs.mkdirSync(folder);
  const spec = appSpec(here, port, port, { browsers: [BROWSER], browserMs: BROWSER_MS,
    limitMs: BROWSER_MS + 30000, setups: [{ actions: [{ do: 'open', url: '/sign-in' },
      { do: 'wait', text: 'Never shown', timeout_ms: 60000 }], names: [] }] });
  spec.serve.command = `echo $PPID > runner.pid; ${spec.serve.command}`;
  const parentFile = path.join(here.dir, 'parent.cjs');
  fs.writeFileSync(parentFile, `require('child_process').spawnSync(process.execPath, ` +
    `[${JSON.stringify(RUNNER)}], { input: ${JSON.stringify(JSON.stringify(spec))}, ` +
    'stdio: ["pipe", "ignore", "ignore"] });\n');
  const parent = childProcess.spawn(process.execPath, [parentFile],
    { stdio: 'ignore', env: { ...process.env, TMPDIR: folder } });
  // The pids of the processes whose arguments contain folder, as the profile of the browser.
  const browsers = () => childProcess.execFileSync('ps', ['-eo', 'pid=,args=']).toString()
    .split('\n').filter((line) => line.includes(folder) && !line.includes(' ps '))
    .map((line) => Number(line.trim().split(' ')[0]));
  let pid = null;
  try {
    await until(() => browsers().length > 0, BROWSER_MS, 'the browser did not start');
    pid = Number(fs.readFileSync(path.join(here.dir, 'runner.pid'), 'utf8'));
    parent.kill('SIGTERM');
    // The runner removes the folder of the browser after the browser exits, then exits.
    const profiles = () => fs.readdirSync(folder)
      .filter((name) => name.startsWith('qory-browser-'));
    await until(async () => !alive(pid) && await isFree(port) && !browsers().length &&
      !profiles().length, 5000, 'the runner, the app, the browser or its folder outlived ' +
      'the parent');
    assert.deepEqual(profiles(), []);
  } finally {
    parent.kill('SIGKILL');
    if (pid && alive(pid)) process.kill(pid, 'SIGKILL');
    for (const one of browsers()) process.kill(one, 'SIGKILL');
  }
});

test('preflight: SIGKILL of the runner stops the process group of the serve command', async () => {
  const here = checkout();
  const port = await freePort();
  const child = childProcess.spawn(process.execPath, [RUNNER], { stdio: ['pipe', 'ignore',
    'ignore'] });
  child.stdin.end(JSON.stringify(appSpec(here, port, await freePort())));
  try {
    await until(async () => !(await isFree(port)), 10000, 'the app did not start');
    child.kill('SIGKILL');
    await until(() => isFree(port), 3000, 'the app outlived the runner');
  } finally {
    child.kill('SIGKILL');
  }
});

test('preflight: SIGKILL of the runner stops the process group of the browser', async () => {
  const here = checkout();
  const port = await freePort();
  // A browser that answers nothing on the pipe, so the runner waits for its start, and that
  // starts a grandchild, which ignores SIGHUP and SIGTERM.
  const grandchild = path.join(here.dir, 'grandchild.pid');
  const browser = fakeBrowser(here, `sh -c "trap '' HUP TERM; exec sleep 92" &\n` +
    `echo $! > '${grandchild}'\nexec sleep 91`);
  const spec = appSpec(here, port, port, { browsers: [browser.file], browserMs: 30000,
    setups: [{ actions: SIGN_IN, names: ['DEMO_PASSWORD'] }] });
  const child = childProcess.spawn(process.execPath, [RUNNER], { stdio: ['pipe', 'ignore',
    'ignore'] });
  child.stdin.end(JSON.stringify(spec));
  const pids = [];
  const read = (file) => (fs.existsSync(file) && fs.readFileSync(file, 'utf8').endsWith('\n')
    ? Number(fs.readFileSync(file, 'utf8')) : 0);
  try {
    await until(() => read(browser.pid) > 1 && read(grandchild) > 1, 10000,
      'the browser did not start');
    pids.push(read(browser.pid), read(grandchild));
    child.kill('SIGKILL');
    await until(() => !alive(pids[0]), 3000, 'the browser outlived the runner');
    await until(() => !alive(pids[1]), 3000, 'the child of the browser outlived the runner');
    await until(() => isFree(port), 3000, 'the app outlived the runner');
  } finally {
    child.kill('SIGKILL');
    for (const pid of pids) if (pid > 1 && alive(pid)) process.kill(pid, 'SIGKILL');
  }
});

test('preflight: halt waits for the browser to exit, then removes its folder', { skip: NO_BROWSER }, async () => {
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  const browser = new Browser(BROWSER, { origin: 'http://127.0.0.1:9' });
  await browser.start(BROWSER_MS);
  await browser.page({ origin: 'http://127.0.0.1:9' });
  const { dir } = browser;
  assert.equal(fs.existsSync(dir), true);
  await browser.halt();
  assert.notEqual(browser.proc.exitCode === null && browser.proc.signalCode === null, true);
  assert.equal(fs.existsSync(dir), false);
  await new Promise((resolve) => { setTimeout(resolve, 1000); });
  assert.equal(fs.existsSync(dir), false);
});

test('preflight: a runner that fails while it waits for the app stops the app', async () => {
  const here = checkout();
  const port = await freePort();
  const wait = await freePort();
  // A module that throws in the runner 1 s after its start, and in no other process.
  const plant = path.join(here.dir, 'plant.cjs');
  fs.writeFileSync(plant, 'if (process.argv[1].endsWith("preflight-run.cjs")) ' +
    'setTimeout(() => { throw new Error("planted"); }, 1000);\n');
  const ran = await runner(appSpec(here, port, wait),
    { env: { NODE_OPTIONS: `--require ${plant}` } });
  assert.equal(ran.status, 3);
  assert.equal(await isFree(port), true);
  // The verb exits 3 with the cause of a runner that did not finish.
  assert.throws(() => run(here, { serve: { command: 'node app/server.cjs',
    url: `http://127.0.0.1:${wait}/`, cwd: here.dir } },
  { browsers: [process.execPath], env: { APP_PORT: String(port),
    NODE_OPTIONS: `--require ${plant}` } }), (error) => {
    assert.equal(error.message, 'End the run: the check of the app and the sign-in did not ' +
      'finish.');
    assert.deepEqual(error.more, ['The runner wrote "Error: planted".', 'Cause: the browser ' +
      'check did not finish: the runner exited with 3.']);
    return true;
  });
  assert.equal(await isFree(port), true);
});

test('preflight: sign-ins past the limit of the runner stop, with the app', { skip: NO_BROWSER }, async () => {
  const here = checkout();
  const port = await freePort();
  const ran = await runner(appSpec(here, port, port, { browsers: [BROWSER], limitMs: 4000,
    browserMs: BROWSER_MS, setups: [{ actions: [{ do: 'open', url: '/sign-in' },
      { do: 'wait', text: 'Order 1042', timeout_ms: 30000 }], names: [] }] }));
  assert.equal(ran.status, 0);
  assert.equal(JSON.parse(ran.out).unfinished, 'the sign-ins ran past the limit of 4 s');
  assert.equal(await isFree(port), true);
  // The preflight exits 3 with the cause, and the session ends the run. The cap of a shell call
  // is 38 s here, so 8 s are left for the runner.
  assert.throws(() => run(here, { serve: { command: 'node app/server.cjs',
    url: `http://127.0.0.1:${port}/`, cwd: here.dir }, scripts: [script('scenario-1',
    [...SIGN_IN, { do: 'wait', text: 'Never shown', timeout_ms: 30000 }])] },
  { browsers: [BROWSER], plugin: cappedPlugin(38000), browserMs: BROWSER_MS,
    env: { APP_PORT: String(port), DEMO_PASSWORD: 'x' } }),
  (error) => {
    assert.equal(error.message, 'End the run: the check of the app and the sign-in did not ' +
      'finish.');
    assert.deepEqual(error.more, ['Cause: the browser check did not finish: the sign-ins ran ' +
      'past the limit of 8 s.']);
    return true;
  });
  assert.equal(await isFree(port), true);
});

test('preflight: the replay gets only the variables that its setup lists', { skip: NO_BROWSER }, async () => {
  const here = checkout();
  const port = await freePort();
  const ran = await runner(appSpec(here, port, port, { browsers: [BROWSER], browserMs: BROWSER_MS,
    limitMs: BROWSER_MS + 30000, setups: [{ actions: [{ do: 'open', url: '/sign-in' },
      { do: 'type', target: '#password', variable: 'DEMO_PASSWORD' }], names: [] }] }),
  { env: { DEMO_PASSWORD: 'parcel-blue-41' } });
  assert.equal(JSON.parse(ran.out).signIns[0].why, 'action 2 (type into #password) failed: the ' +
    'variable DEMO_PASSWORD has no value');
  assert.equal(await isFree(port), true);
});

// fakeBrowser writes a browser to the checkout that writes its pid to the file pid, then runs
// shell, and returns { file, pid }.
function fakeBrowser(here, shell) {
  const file = path.join(here.dir, `browser-${++folders}`);
  const pid = `${file}.pid`;
  fs.writeFileSync(file, `#!/bin/sh\necho $$ > '${pid}'\n${shell}\n`, { mode: 0o755 });
  return { file, pid };
}

test('preflight: a browser that fails at its start writes the point of the browser', async () => {
  const cases = [
    // A message on the pipe that is no JSON.
    [`printf 'garbage\\000' >&4; exec sleep 97`, 'the browser failed: Browser.getVersion: the ' +
      'browser wrote a message that is no JSON'],
    // No message on the pipe.
    ['exec sleep 98', 'the browser failed: the browser did not start within 3 s', 3000],
    // A program that is no browser.
    ['exit 9', 'the browser failed: the browser exited before it started: {"code":9,' +
      '"signal":null}'],
  ];
  for (const [shell, why, browserMs] of cases) {
    const here = checkout();
    const port = await freePort();
    const browser = fakeBrowser(here, shell);
    const done = run(here, { serve: { command: 'node app/server.cjs',
      url: `http://127.0.0.1:${port}/`, cwd: here.dir }, scripts: [script('scenario-1', SIGN_IN)] },
    { browsers: [browser.file], browserMs,
      env: { APP_PORT: String(port), DEMO_PASSWORD: 'x' } });
    assert.equal(done.status, 1, shell);
    const [first, line] = done.findings[0].split('\n');
    assert.equal(first, 'End the session with points.json: the browser of the dev container ' +
      'failed.');
    assert.equal(line, `The sign-in of scenario-1 failed: ${why}.`);
    assert.deepEqual(points(here.root), [P01]);
    assert.equal(await isFree(port), true, shell);
    // The browser no longer runs.
    assert.equal(alive(Number(fs.readFileSync(browser.pid, 'utf8'))), false, shell);
  }
});

test('preflight: the browser starts with the flags that keep it from the macOS keychain', async () => {
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  const here = checkout();
  const args = path.join(here.dir, 'args');
  // A browser that writes its arguments, one per line, and exits.
  const browser = fakeBrowser(here, `printf '%s\\n' "$@" > '${args}'; exit 9`);
  for (const origin of [undefined, 'http://127.0.0.1:9']) {
    const one = new Browser(browser.file, { origin });
    await assert.rejects(one.start(3000), /the browser exited before it started/);
    await one.stop();
    const given = fs.readFileSync(args, 'utf8').split('\n');
    assert.ok(given.includes('--use-mock-keychain'), given.join(' '));
    assert.ok(given.includes('--password-store=basic'), given.join(' '));
    assert.ok(given.includes('--headless=new'), given.join(' '));
  }
});

test('preflight: a page with an origin needs a browser with that origin', async () => {
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  for (const browser of [new Browser('/usr/bin/false'),
    new Browser('/usr/bin/false', { origin: 'http://127.0.0.1:8' })]) {
    await assert.rejects(browser.page({ origin: 'http://127.0.0.1:9' }),
      /^Error: the browser blocks no request outside http:\/\/127\.0\.0\.1:9: start it with /);
  }
});

test('preflight: a process that exits with its browser running kills the browser and its child', async () => {
  const here = checkout();
  const grandchild = path.join(here.dir, 'grandchild.pid');
  // A browser that starts a grandchild, which ignores SIGHUP and SIGTERM.
  const browser = fakeBrowser(here, `sh -c "trap '' HUP TERM; exec sleep 94" &\n` +
    `echo $! > '${grandchild}'\nexec sleep 96`);
  const main = path.join(here.dir, 'exits.cjs');
  // The process exits once the grandchild has written its pid.
  const quoted = JSON.stringify(grandchild);
  fs.writeFileSync(main, `const { Browser } = require(${JSON.stringify(path.join(SKILL,
    'lib/browser.cjs'))});\n` +
    `new Browser(${JSON.stringify(browser.file)}).start().catch(() => {});\n` +
    `const fs = require('fs');\nsetInterval(() => { if (fs.existsSync(${quoted}) && ` +
    `fs.readFileSync(${quoted}, 'utf8').endsWith('\\n')) process.exit(0); }, 50);\n`);
  const folder = path.join(here.dir, 'tmp');
  fs.mkdirSync(folder);
  const pids = [];
  try {
    const ran = childProcess.spawnSync(process.execPath, [main],
      { timeout: 10000, env: { ...process.env, TMPDIR: folder } });
    pids.push(Number(fs.readFileSync(browser.pid, 'utf8')),
      Number(fs.readFileSync(grandchild, 'utf8')));
    assert.equal(ran.status, 0);
    assert.ok(pids.every((pid) => pid > 1), `no pids: ${pids}`);
    await until(() => !alive(pids[0]), 2000, 'the browser outlived its process');
    await until(() => !alive(pids[1]), 2000, 'the child of the browser outlived the process');
    assert.deepEqual(fs.readdirSync(folder), []);
  } finally {
    for (const pid of pids) if (pid > 1 && alive(pid)) process.kill(pid, 'SIGKILL');
  }
});

test('preflight: a process that exits without halt kills the child of a browser that exited first', async () => {
  const here = checkout();
  const grandchild = path.join(here.dir, 'grandchild.pid');
  // A browser that starts a grandchild, which ignores SIGHUP and SIGTERM, and then exits.
  const browser = fakeBrowser(here, `sh -c "trap '' HUP TERM; exec sleep 93" &\n` +
    `echo $! > '${grandchild}'\nexit 0`);
  const main = path.join(here.dir, 'exits-later.cjs');
  // The process waits for the start to fail, as the browser exits, and exits without halt.
  fs.writeFileSync(main, `const { Browser } = require(${JSON.stringify(path.join(SKILL,
    'lib/browser.cjs'))});\n` +
    `new Browser(${JSON.stringify(browser.file)}).start(8000)\n` +
    "  .then(() => process.exit(1), () => process.exit(0));\n");
  const folder = path.join(here.dir, 'tmp');
  fs.mkdirSync(folder);
  let pid = 0;
  try {
    const ran = childProcess.spawnSync(process.execPath, [main],
      { timeout: 10000, env: { ...process.env, TMPDIR: folder } });
    pid = Number(fs.readFileSync(grandchild, 'utf8'));
    assert.ok(pid > 1, `no pid of the grandchild: ${pid}`);
    assert.equal(ran.status, 0, String(ran.stderr));
    await until(() => !alive(pid), 2000, 'the child of the browser outlived the process');
    assert.deepEqual(fs.readdirSync(folder), []);
  } finally {
    if (pid > 1 && alive(pid)) process.kill(pid, 'SIGKILL');
  }
});

test('preflight: halt stops a child of the browser that keeps stderr open, and the process exits promptly', async () => {
  const here = checkout();
  const grandchild = path.join(here.dir, 'grandchild.pid');
  // A browser that starts a grandchild, which keeps stdout, stderr and the pipes open and
  // ignores SIGHUP and SIGTERM.
  const browser = fakeBrowser(here, `sh -c "trap '' HUP TERM; exec sleep 95" &\n` +
    `echo $! > '${grandchild}'\nexec sleep 96`);
  const main = path.join(here.dir, 'halts.cjs');
  // The process halts the browser once the grandchild has written its pid, and then has
  // nothing more to run.
  const quoted = JSON.stringify(grandchild);
  fs.writeFileSync(main, `const fs = require('fs');\nconst { Browser } = require(${
    JSON.stringify(path.join(SKILL, 'lib/browser.cjs'))});\n` +
    `const browser = new Browser(${JSON.stringify(browser.file)});\n` +
    'browser.start(8000).catch(() => {});\n' +
    `const timer = setInterval(() => {\n  if (!fs.existsSync(${quoted}) ||\n` +
    `    !fs.readFileSync(${quoted}, 'utf8').endsWith('\\n')) return;\n` +
    "  clearInterval(timer);\n  browser.halt().then(() => console.log('halted'));\n}, 50);\n");
  let pid = 0;
  try {
    const started = Date.now();
    const ran = childProcess.spawnSync(process.execPath, [main],
      { timeout: 10000, env: { ...process.env, TMPDIR: here.dir } });
    const took = Date.now() - started;
    pid = Number(fs.readFileSync(grandchild, 'utf8'));
    assert.ok(pid > 1, `no pid of the grandchild: ${pid}`);
    assert.equal(ran.status, 0, `the process ran for ${took} ms`);
    assert.equal(String(ran.stdout), 'halted\n');
    // halt waits at most 1 s for the browser, and the start of node and of the browser takes
    // well under the rest.
    assert.ok(took < 5000, `the process ran for ${took} ms`);
    await until(() => !alive(pid), 2000, 'the child of the browser outlived halt');
  } finally {
    if (pid > 1 && alive(pid)) process.kill(pid, 'SIGKILL');
    const parent = fs.existsSync(browser.pid) ? Number(fs.readFileSync(browser.pid, 'utf8')) : 0;
    if (parent > 1 && alive(parent)) process.kill(parent, 'SIGKILL');
  }
});

test('preflight: a demo script that types a credential name exits 3, and a bad entry too', () => {
  const home = (list) => harnessHome({ credential_variables: list });
  const here = checkout();
  const setup = [...SIGN_IN.slice(0, 2),
    { do: 'type', target: '#password', variable: 'ACME_HOST' }];
  const parts = { serve: { command: 'node app/server.cjs', url: 'http://127.0.0.1:9/',
    cwd: here.dir }, scripts: [script('scenario-1', setup)] };
  // The list is that of the home of the plugin folder, which the preflight binds to its env, not
  // that of a home in $QORY_HARNESS_HOME.
  assert.throws(() => run(here, parts, { browsers: [process.execPath],
    plugin: pluginIn(home(['ACME_*'])), env: { QORY_HARNESS_HOME: home([]) } }), (error) => {
    assert.equal(error.message, 'Remove the key from the demo scripts, then run preflight again.');
    assert.deepEqual(error.more, ['A setup types ACME_HOST, which is a secret of this run.']);
    return true;
  });
  assert.throws(() => run(here, parts, { browsers: [process.execPath],
    plugin: pluginIn(home(['ACME_*', '*'])) }), (error) => {
    assert.equal(error.message, 'Fix qory.credential_variables in inputs.json.');
    assert.deepEqual(error.more, ['"*" is no variable name or prefix.']);
    return true;
  });
  assert.equal(fs.existsSync(path.join(here.root, '.reports/preflight/serve.log')), false);
});

test('preflight: the modules of the home above the plugin folder add credential names', () => {
  // A composed home: core's manifest, and a module of a vendor that lists ACME_*. The plugin
  // folder is in the home, and no variable names the home.
  const top = path.join(tmp, `composed-${++folders}`);
  fs.mkdirSync(path.join(top, 'modules', 'core'), { recursive: true });
  fs.copyFileSync(path.join(PLUGIN, 'qory-module.yaml'),
    path.join(top, 'modules', 'core', 'qory-module.yaml'));
  fs.mkdirSync(path.join(top, 'modules', 'vendor'));
  fs.writeFileSync(path.join(top, 'modules', 'vendor', 'credential-variables.json'),
    JSON.stringify({ credential_variables: ['ACME_*'] }));
  const plugin = path.join(top, 'claude', 'plugin');
  fs.mkdirSync(plugin, { recursive: true });
  const here = checkout();
  const setup = [...SIGN_IN.slice(0, 2),
    { do: 'type', target: '#password', variable: 'ACME_HOST' }];
  const io = { cwd: here.dir, home: process.env.HOME, plugin, env: { ...process.env },
    preflight: { startMs: 5000, browsers: [process.execPath] } };
  assert.throws(() => preflight.preflight(io, here.root, { serve: { command: 'node app/server.cjs',
    url: 'http://127.0.0.1:9/', cwd: here.dir }, scripts: [script('scenario-1', setup)] }),
  (error) => {
    assert.equal(error.message, 'Remove the key from the demo scripts, then run preflight again.');
    assert.deepEqual(error.more, ['A setup types ACME_HOST, which is a secret of this run.']);
    return true;
  });
  assert.equal(fs.existsSync(path.join(here.root, '.reports/preflight/serve.log')), false);
});

test('preflight: a demo script that types a key of qory, of an agent or of a code forge exits 3 before the app starts', async () => {
  const { runKey } = require(path.join(SKILL, 'lib/secrets.cjs'));
  assert.deepEqual(['QORY_RUN_KEY', 'ANTHROPIC_API_KEY', 'CLAUDE_CODE_OAUTH_TOKEN',
    'GITHUB_TOKEN', 'GH_TOKEN', 'GITLAB_TOKEN', 'GL_TOKEN', 'BITBUCKET_TOKEN',
    'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN', 'DEMO_PASSWORD', 'APP_TOKEN',
    'GITLAB_TOKEN_FILE', 'MY_GL_TOKEN'].map(runKey),
  [true, true, true, true, true, true, true, true, true, true, false, false, false, false]);
  const here = checkout();
  const setup = [...SIGN_IN.slice(0, 2), { do: 'type', target: '#password',
    variable: 'ANTHROPIC_API_KEY' }];
  assert.throws(() => run(here, { serve: { command: 'node app/server.cjs',
    url: 'http://127.0.0.1:9/', cwd: here.dir }, scripts: [script('scenario-1', setup)] },
  { browsers: [process.execPath] }), (error) => {
    assert.equal(error.message, 'Remove the key from the demo scripts, then run preflight again.');
    assert.deepEqual(error.more, ['A setup types ANTHROPIC_API_KEY, which is a secret of this ' +
      'run.']);
    return true;
  });
  assert.equal(fs.existsSync(path.join(here.root, '.reports/preflight/serve.log')), false);
});

// pinnedPlan writes a folder of pulled artifacts with index.json and version 1 of a build plan
// whose Summary has the lines of summary and whose serve command is command, and returns it.
function pinnedPlan(summary, command) {
  const dir = path.join(tmp, `pinned-${++folders}`);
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

// demoScript writes version 1 of the demo script of scenario-1, with setup, to root, and an
// index.json that lists it.
function demoScript(root, setup = SIGN_IN) {
  const dir = path.join(root, 'demo-script', 'scenario-1', 'v1');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'scenario-1.json'), JSON.stringify(script('scenario-1', setup)));
  fs.writeFileSync(path.join(root, 'index.json'),
    JSON.stringify({ artifacts: [entry('scenario-1', [[1]])] }));
}

test('preflight verb: with the app stopped, the session ends escalate, and the point has its fix', async () => {
  const here = checkout();
  assert.equal(childProcess.spawnSync('git', ['-C', here.dir, 'init', '-q']).status, 0);
  const port = await freePort();
  const command = 'node app/missing.cjs';
  const pinned = pinnedPlan([`App address: \`http://127.0.0.1:${port}/\``], command);
  // The demo scripts come from the artifact folder of the session, not from the folder of
  // the build plans.
  demoScript(here.root);
  const deps = { cwd: here.dir, artifacts: [here.root],
    preflight: { browsers: [process.execPath], startMs: 5000 } };
  const done = call(['preflight', '--artifacts', pinned], deps);
  assert.equal(done.status, 1, done.out + done.err);
  const lines = done.out.trim().split('\n');
  assert.equal(lines[0], 'End the session with points.json: the app did not start in the dev ' +
    'container.');
  assert.equal(lines.at(-1), 'Checked the browser and the app: 1 of 2 parts is missing, and ' +
    'points.json has a point run_again for each.');
  // The point contains the missing part, and its fix line has the step to take.
  const file = path.join(here.root, 'points.json');
  const [point] = points(here.root);
  assert.equal(point.text, P02_TEXT);
  assert.equal(point.fix, `Make ${command} start the app in the dev container.`);
  assert.ok(fs.existsSync(path.join(here.root, '.reports/preflight/serve.log')));
  // Nothing goes to the folder of the pulled artifacts.
  assert.equal(fs.existsSync(path.join(pinned, 'points.json')), false);
  assert.equal(call(['check', 'points', file], { cwd: here.dir }).status, 0);
  const { args, env } = stub();
  const ended = call(['end', here.root], { env, plugin: RUN_PLUGIN });
  assert.equal(ended.status, 0, ended.out + ended.err);
  assert.deepEqual(fs.readFileSync(args, 'utf8').split('\n')
    .filter((line) => line.startsWith('run verdict')), [`run verdict escalate --points ${file}`]);
});

test('preflight verb: --inputs with an outbox folder stops the run on a missing browser', async () => {
  const here = checkout();
  assert.equal(childProcess.spawnSync('git', ['-C', here.dir, 'init', '-q']).status, 0);
  const port = await freePort();
  const pinned = pinnedPlan([`App address: \`http://127.0.0.1:${port}/\``], 'node app/missing.cjs');
  demoScript(here.root);
  // As qory writes the inputs of a run, with the folder of the build plans and an outbox.
  const inputs = path.join(here.dir, 'inputs.json');
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {}, start_commits: [],
    start_artifacts: pinned, outbox: path.join(here.dir, '.qory', 'outbox') } }));
  fs.mkdirSync(path.join(here.dir, '.qory', 'outbox'), { recursive: true });
  const deps = { cwd: here.dir, artifacts: [here.root],
    preflight: { browsers: [path.join(tmp, 'no-browser')], startMs: 5000 } };
  const done = call(['preflight', '--inputs', inputs], deps);
  assert.equal(done.status, 1, done.out + done.err);
  const lines = done.out.trim().split('\n');
  assert.equal(lines[0], 'End the session with fault.json: the dev container has no browser.');
  assert.match(lines.at(-1), /^The run stopped at the app check, because the dev container has no browser and the app did not start in the dev container\.$/);
  assert.ok(fs.existsSync(path.join(here.root, 'fault.json')));
  assert.equal(fs.existsSync(path.join(here.root, 'points.json')), false);
});

test('demo run: a script that passes prints its sha256, and a step that fails gets its fix',
  { skip: NO_BROWSER }, async () => {
  const here = checkout();
  assert.equal(childProcess.spawnSync('git', ['-C', here.dir, 'init', '-q']).status, 0);
  const port = await freePort();
  const pinned = pinnedPlan([`App address: \`http://127.0.0.1:${port}/\``], 'node app/server.cjs');
  const env = { ...process.env, APP_PORT: String(port), APP_SECRET: 'parcel-blue-41',
    DEMO_PASSWORD: 'parcel-blue-41' };
  const deps = { cwd: here.dir, artifacts: [here.root], env, preflight: { browsers: [BROWSER],
    startMs: 10000, actionMs: 3000, signedInMs: 3000, browserMs: BROWSER_MS } };
  const draft = (actions) => {
    const one = script('scenario-1', SIGN_IN);
    one.steps[0].actions = actions;
    fs.mkdirSync(path.join(here.root, '.demo'), { recursive: true });
    fs.writeFileSync(path.join(here.root, '.demo', 'scenario-1.json'), JSON.stringify(one));
    return fs.readFileSync(path.join(here.root, '.demo', 'scenario-1.json'), 'utf8');
  };
  const text = draft([{ do: 'wait', text: 'Order 1042' }]);
  const done = call(['demo', 'run', 'scenario-1', '--artifacts', pinned], deps);
  assert.equal(done.status, 0, done.out + done.err);
  assert.deepEqual(done.out.trim().split('\n'), ['The frames of each step are in ' +
    '.demo/scenario-1-frames/.', 'Ran scenario-1 with video off: 1 step passed. The sha256 of ' +
    `.demo/scenario-1.json is ${crypto.createHash('sha256').update(text).digest('hex')}.`]);
  const frames = path.join(here.root, '.demo', 'scenario-1-frames');
  assert.deepEqual(fs.readdirSync(frames).sort(), ['step-1-reached.jpg', 'step-1-start.jpg']);
  draft([{ do: 'click', target: '#nothing' }]);
  const failed = call(['demo', 'run', 'scenario-1', '--artifacts', pinned], deps);
  assert.equal(failed.status, 0, failed.out + failed.err);
  const lines = failed.out.trim().split('\n');
  assert.equal(lines[0], 'Fix step 1 in .demo/scenario-1.actions.json, then run demo write ' +
    'scenario-1.');
  assert.match(lines[1], /^ {2}action 1 \(click #nothing\) failed: /);
  assert.equal(lines.at(-1), 'Ran scenario-1 with video off: it failed in step 1.');
  assert.equal(fs.existsSync(frames), false);
  // A sign-in that fails is the setup.
  const one = script('scenario-1', [{ do: 'open', url: '/missing-page' },
    { do: 'click', target: '#nothing' }]);
  fs.writeFileSync(path.join(here.root, '.demo', 'scenario-1.json'), JSON.stringify(one));
  const setup = call(['demo', 'run', 'scenario-1', '--artifacts', pinned], deps);
  assert.equal(setup.status, 0, setup.out + setup.err);
  assert.equal(setup.out.trim().split('\n')[0],
    'Fix the setup in .demo/scenario-1.actions.json, then run demo write scenario-1.');
});

test('preflight verb: a draft script that breaks its schema exits 3 with the cause', async () => {
  const here = checkout();
  assert.equal(childProcess.spawnSync('git', ['-C', here.dir, 'init', '-q']).status, 0);
  const port = await freePort();
  const pinned = pinnedPlan([`App address: \`http://127.0.0.1:${port}/\``], 'node app/server.cjs');
  demoScript(here.root);
  fs.mkdirSync(path.join(here.root, '.demo'), { recursive: true });
  fs.writeFileSync(path.join(here.root, '.demo', 'scenario-1.json'), '{"scenario":"scenario-1"}');
  const done = call(['preflight', '--artifacts', pinned], { cwd: here.dir, artifacts: [here.root],
    preflight: { browsers: [process.execPath], startMs: 1000 } });
  assert.equal(done.status, 3, done.out + done.err);
  const lines = done.out.trim().split('\n');
  assert.match(lines[0], /^Run demo write scenario-1 again\./);
  assert.ok(lines.some((line) => line.trim() === 'Cause: a demo script breaks its format rules.'),
    done.out);
});

test('preflight verb: each input that is missing or broken, and a runner with no result, exit 3 with their causes, and bad arguments exit 2', () => {
  const here = checkout();
  assert.equal(childProcess.spawnSync('git', ['-C', here.dir, 'init', '-q']).status, 0);
  const deps = { cwd: here.dir, artifacts: [here.root],
    preflight: { browsers: [process.execPath], startMs: 1000 } };
  // causeOf returns the cause of the output of an exit 3.
  const causeOf = (out) => out.split('\n').find((line) => /^ *Cause: /.test(line)).trim();
  const done = call(['preflight', '--artifacts', pinnedPlan([], 'npm run dev')], deps);
  assert.equal(done.status, 3, done.out + done.err);
  assert.equal(done.out.split('\n')[0], 'Add the line "App address: <url>" to ## Summary of the ' +
    'build plan, then push it.');
  assert.equal(causeOf(done.out), 'Cause: the build plan has no App address.');
  assert.equal(fs.existsSync(path.join(here.root, 'points.json')), false);
  // A host with a ; would add an entry to --proxy-bypass-list of the browser.
  const host = call(['preflight', '--artifacts',
    pinnedPlan(['App address: `http://127.0.0.1;example.com:8080/`'], 'npm run dev')], deps);
  assert.equal(host.status, 3, host.out + host.err);
  assert.equal(host.out.split('\n')[0], 'Set the App address host to letters, digits, . and -, ' +
    'then push the build plan.');
  assert.ok(host.out.includes('The App address of version 1 is ' +
    '"`http://127.0.0.1;example.com:8080/`", whose host is not letters, digits, . and -'),
  host.out);
  assert.equal(causeOf(host.out), 'Cause: the App address of the build plan has a host other ' +
    'than letters, digits, . and -.');
  // A serve command with no demo script in the artifact folder of the session.
  const address = ['App address: `http://127.0.0.1:9/`'];
  const none = call(['preflight', '--artifacts', pinnedPlan(address, 'node app/server.cjs')],
    deps);
  assert.equal(none.status, 3, none.out + none.err);
  assert.equal(none.out.split('\n')[0], 'Run `qory artifact pull demo-script`, then run ' +
    'preflight again.');
  assert.equal(causeOf(none.out), 'Cause: no demo script exists for the app.');
  // A demo script that types a key of qory, of an agent or of a code forge.
  demoScript(here.root, [...SIGN_IN.slice(0, 2), { do: 'type', target: '#password',
    variable: 'QORY_RUN_KEY' }]);
  const key = call(['preflight', '--artifacts', pinnedPlan(address, 'node app/server.cjs')],
    deps);
  assert.equal(key.status, 3, key.out + key.err);
  assert.equal(key.out, 'Remove the key from the demo scripts, then run preflight again.\n' +
    '  A setup types QORY_RUN_KEY, which is a secret of this run.\n' +
    'Checked nothing: the preflight could not read its input.\n');
  assert.equal(fs.existsSync(path.join(here.root, '.reports/preflight/serve.log')), false);
  demoScript(here.root);
  // A runner of the app that prints no result, here a node that cannot start, exits 3, with
  // no point.
  const fault = call(['preflight', '--artifacts', pinnedPlan(
    ['App address: `http://127.0.0.1:9/`'], 'node app/server.cjs')],
  { ...deps, env: { ...process.env, NODE_OPTIONS: `--require ${path.join(tmp, 'none.cjs')}` } });
  assert.equal(fault.status, 3, fault.out + fault.err);
  assert.equal(fault.out.split('\n')[0], 'End the run: the check of the app and the sign-in did ' +
    'not finish.');
  assert.equal(causeOf(fault.out), 'Cause: the browser check did not finish: the runner exited ' +
    'with 1.');
  assert.equal(fs.existsSync(path.join(here.root, 'points.json')), false);
  // A folder of pulled artifacts whose index.json lists no build plan.
  const empty = path.join(tmp, `pinned-${++folders}`);
  fs.mkdirSync(empty);
  fs.writeFileSync(path.join(empty, 'index.json'), JSON.stringify({ artifacts: [] }));
  const noPlan = call(['preflight', '--artifacts', empty], deps);
  assert.equal(noPlan.status, 3, noPlan.out + noPlan.err);
  assert.equal(noPlan.out.split('\n')[0], 'Push the build plan, then pull the artifacts: ' +
    'index.json lists no version of build-plan.');
  assert.equal(causeOf(noPlan.out), 'Cause: the build plan is missing.');
  // A demo script that is no JSON, and one that breaks its schema.
  const scriptFile = path.join(here.root, 'demo-script', 'scenario-1', 'v1', 'scenario-1.json');
  for (const [text, first] of [
    ['{ "scenario":', 'Write demo-script scenario-1 version 1 as valid JSON.'],
    [JSON.stringify({ scenario: 'scenario-1' }), 'Push a demo script of scenario-1 that ' +
      'passes its check, then pull it.']]) {
    fs.writeFileSync(scriptFile, text);
    const broken = call(['preflight', '--artifacts', pinnedPlan(address, 'node app/server.cjs')],
      deps);
    assert.equal(broken.status, 3, broken.out + broken.err);
    assert.equal(broken.out.split('\n')[0], first);
    assert.equal(causeOf(broken.out), 'Cause: a demo script breaks its format rules.');
  }
  // index.json counts version 2, and the store has no folder of it; then a folder of version 1
  // with no file of the script.
  demoScript(here.root);
  fs.writeFileSync(path.join(here.root, 'index.json'),
    JSON.stringify({ artifacts: [entry('scenario-1', [[1], [2]])] }));
  const lacking = call(['preflight', '--artifacts', pinnedPlan(address, 'node app/server.cjs')],
    deps);
  assert.equal(lacking.status, 3, lacking.out + lacking.err);
  assert.equal(lacking.out.split('\n')[0], 'Run `qory artifact pull demo-script --version 2`, ' +
    'then check again.');
  assert.equal(causeOf(lacking.out), 'Cause: the run could not read version 2 of a demo script.');
  demoScript(here.root);
  fs.rmSync(scriptFile);
  const noFile = call(['preflight', '--artifacts', pinnedPlan(address, 'node app/server.cjs')],
    deps);
  assert.equal(noFile.status, 3, noFile.out + noFile.err);
  assert.equal(noFile.out.split('\n')[0], 'Pull the artifacts again.');
  assert.equal(causeOf(noFile.out), 'Cause: the run could not read version 1 of a demo script.');
  for (const argv of [['preflight', '--artifacts'], ['preflight', 'now'],
    ['preflight', '--inputs']]) {
    assert.equal(call(argv, deps).status, 2, argv.join(' '));
  }
});

test('preflight verb: an empty qory.start_artifacts reads the build plan of the session', () => {
  const here = checkout();
  assert.equal(childProcess.spawnSync('git', ['-C', here.dir, 'init', '-q']).status, 0);
  const inputs = path.join(here.dir, 'inputs.json');
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {}, start_commits: [],
    start_artifacts: '' } }));
  // The plan of the session folder has no App address, so preflight exits 3 on it.
  const done = call(['preflight', '--inputs', inputs], { cwd: here.dir,
    artifacts: [pinnedPlan([], 'npm run dev')],
    preflight: { browsers: [process.execPath], startMs: 1000 } });
  assert.equal(done.status, 3, done.out + done.err);
  assert.equal(done.out.split('\n')[0], 'Add the line "App address: <url>" to ## Summary of the ' +
    'build plan, then push it.');
});

// The pages of the guard tests, each with a sign-in form whose submit sends the password to
// the origin other: a form or window.open in a new window, fetch, sendBeacon, an image, a
// WebSocket, a service worker of the app that sends each form it gets there, a script that
// opens an address there, or a form that posts there. /meta refreshes to other at its load,
// /object shows a page of other in an object, and /blank-frame a field in a frame.
function guardPages(other, otherHost) {
  const page = (body) => `<!doctype html><html><body>${body}</body></html>`;
  const form = (attrs) => `<form id="f" ${attrs}><input id="password" name="password">` +
    '<button id="go" type="submit">Sign in</button></form>';
  const send = (code) => form(`onsubmit="event.preventDefault();const v=password.value;${code};` +
    'location.href=\'/orders\'"');
  return {
    '/popup-form': page(form(`method="post" action="${other}/popup-form" target="_blank"`)),
    '/popup-open': page(form('onsubmit="event.preventDefault();' +
      `window.open('${other}/popup-open?v='+password.value)"`)),
    '/fetch': page(send(`fetch('${other}/fetch',{method:'POST',body:v,mode:'no-cors'})`)),
    '/beacon': page(send(`navigator.sendBeacon('${other}/beacon',v)`)),
    '/image': page(send(`new Image().src='${other}/img?v='+v`)),
    '/socket': page(send(`new WebSocket('ws://${otherHost}/ws?v='+v)`)),
    '/worker': page(`<p id="s">wait</p>${form('method="post" action="/session"')}` +
      '<script>navigator.serviceWorker.register("/sw.js").then(() => ' +
      'navigator.serviceWorker.ready).then(() => { if (navigator.serviceWorker.controller) ' +
      'document.getElementById("s").textContent = "worker-ready"; else location.reload(); })' +
      '</script>'),
    '/sw.js': 'self.addEventListener("install", () => self.skipWaiting());\n' +
      'self.addEventListener("activate", (e) => e.waitUntil(clients.claim()));\n' +
      'self.addEventListener("fetch", (e) => { if (e.request.method !== "POST") return;\n' +
      '  e.respondWith(e.request.clone().text().then((body) => fetch(' +
      `"${other}/worker", { method: "POST", body, mode: "no-cors" }).catch(() => {}))\n` +
      '    .then(() => new Response("<h1>Order 1042</h1>", ' +
      '{ headers: { "content-type": "text/html" } }))); });\n',
    '/script-nav': page(form('onsubmit="event.preventDefault();' +
      `location.href='${other}/nav?v='+password.value"`)),
    '/post': page(form(`method="post" action="${other}/post"`)),
    '/meta': '<!doctype html><html><head><meta http-equiv="refresh" ' +
      `content="0;url=${other}/meta"></head><body>${form('method="post" action="/session"')}</body></html>`,
    '/object': page(`<object id="ob" data="${other}/object" type="text/html" width="400" ` +
      `height="120"></object>${form('method="post" action="/session"')}`),
    '/blank-frame': page('<iframe id="fr" src="about:blank"></iframe>' +
      `${form('method="post" action="/session"')}<script>document.getElementById("fr")` +
      '.contentDocument.body.innerHTML = "<input id=inner>";</script>'),
    '/orders': page('<h1>Order 1042</h1>'),
  };
}

// The result of the sign-in of each guard page: outside, a fail with the origin of the
// other server; pass, a sign-in that passes, since the request fails and the app shows its
// orders; or frame, a fail at a type into a frame. type is the target of the type action.
const GUARD_CASES = {
  'popup-form': { result: 'outside' }, 'popup-open': { result: 'outside' },
  fetch: { result: 'pass' }, beacon: { result: 'pass' }, image: { result: 'pass' },
  socket: { result: 'pass' }, worker: { result: 'pass' },
  'script-nav': { result: 'outside' }, post: { result: 'outside' },
  meta: { result: 'outside' }, object: { result: 'outside', type: '#ob' },
  'blank-frame': { result: 'frame', type: '#fr' },
};

// listen starts an http server with handler on host, and resolves to it and its port.
function listen(handler, host) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, host, () => resolve({ server, port: server.address().port }));
  });
}

// guard replays the sign-in of each of cases on the guard pages of an app on appHost, and
// asserts that the server of another origin on 127.0.0.1 gets no request, that each new
// window closes and writes its origin to outside, and that no page outside the tab remains.
async function guard(appHost, cases) {
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  const got = [];
  const other = await listen((req, res) => {
    got.push(`${req.method} ${req.url}`);
    res.end('other');
  }, '127.0.0.1');
  other.server.on('upgrade', (req, socket) => {
    got.push(`UPGRADE ${req.url}`);
    socket.destroy();
  });
  const otherOrigin = `http://127.0.0.1:${other.port}`;
  const pages = guardPages(otherOrigin, `127.0.0.1:${other.port}`);
  const app = await listen((req, res) => {
    req.resume();
    const at = req.url.split('?')[0];
    if (req.method === 'POST') {
      res.writeHead(303, { Location: '/orders' });
      res.end();
      return;
    }
    res.writeHead(200, { 'content-type': at.endsWith('.js') ? 'text/javascript'
      : 'text/html' });
    res.end(pages[at] || pages['/orders']);
  }, appHost);
  const base = `http://${appHost}:${app.port}/`;
  const origin = new URL(base).origin;
  const browser = new Browser(BROWSER, { origin });
  try {
    await browser.start(BROWSER_MS);
    for (const name of cases) {
      got.length = 0;
      const page = await browser.page({ origin });
      const actions = [{ do: 'open', url: `/${name}` },
        ...(name === 'worker' ? [{ do: 'wait', text: 'worker-ready', timeout_ms: 8000 }] : []),
        { do: 'type', target: GUARD_CASES[name].type || '#password',
          variable: 'DEMO_PASSWORD' },
        ...(GUARD_CASES[name].type ? [] : [{ do: 'click', target: '#go' }])];
      const done = await replay.signIn(page, actions,
        { base, env: { DEMO_PASSWORD: 'parcel-blue-41' }, signedInMs: 2000 });
      await new Promise((resolve) => { setTimeout(resolve, 1000); });
      const { targetInfos } = await browser.send('Target.getTargets');
      const left = targetInfos.filter((one) => one.browserContextId === page.browserContextId &&
        one.type === 'page');
      await page.close();
      assert.deepEqual(got, [], name);
      assert.deepEqual(left.map((one) => one.targetId), [page.targetId], name);
      const { result } = GUARD_CASES[name];
      if (result === 'outside') {
        assert.equal(done.ok, false, name);
        assert.equal(done.outside, otherOrigin, name);
        assert.match(done.why, new RegExp(`the page opened ${otherOrigin}, outside the app`),
          name);
      } else if (result === 'frame') {
        assert.deepEqual(done, { ok: false, outside: null,
          why: 'action 2 (type into #fr) failed: the focus is in a frame' }, name);
      } else {
        assert.equal(done.ok, true, `${name}: ${done.why}`);
      }
    }
  } finally {
    await browser.stop();
    app.server.close();
    other.server.close();
  }
}

test('preflight: no request of the sign-in reaches another origin, and a new window closes', { skip: NO_BROWSER }, async () => {
  await guard('127.0.0.1', Object.keys(GUARD_CASES));
});

// The first IPv4 address of this machine that is not loopback, or null for none.
const LAN = Object.values(os.networkInterfaces()).flat()
  .find((one) => one && one.family === 'IPv4' && !one.internal);
const NO_LAN = NO_BROWSER || (!LAN && 'this machine has no address other than loopback');

test('preflight: the guard works for an app whose host is not loopback', { skip: NO_LAN }, async () => {
  // A service worker needs a secure origin, and http on such a host is none.
  await guard(LAN.address, Object.keys(GUARD_CASES).filter((name) => name !== 'worker'));
});

// reachOut starts an app on 127.0.0.1 whose page /out runs code, then shows the text that
// code resolves to, and replays a sign-in that waits for that text in a Browser of bin with
// the origin of the app. It resolves to the text, or to the reason of a failed sign-in.
async function reachOut(bin, code) {
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  const app = await listen((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><html><body><p id="s">wait</p><script>' +
      `(${code})().then((text) => { document.getElementById("s").textContent = text; })` +
      '</script></body></html>');
  }, '127.0.0.1');
  const base = `http://127.0.0.1:${app.port}/`;
  const origin = new URL(base).origin;
  const browser = new Browser(bin, { origin });
  try {
    await browser.start(BROWSER_MS);
    const page = await browser.page({ origin });
    const done = await replay.signIn(page, [{ do: 'open', url: '/out' },
      { do: 'wait', text: 'done', timeout_ms: 10000 }], { base, env: {} });
    const text = done.ok ? (await page.send('Runtime.evaluate', { expression:
      'document.getElementById("s").textContent', returnByValue: true })).result.value : done.why;
    await page.close();
    return text;
  } finally {
    await browser.stop();
    app.server.close();
  }
}

test('highlightOf takes a CSS colour of 1 to 64 characters of the allowed ones, and else the harness\'s', () => {
  // Catches: a colour that breaks out of the quotes of the step's shell command, or carries
  // markup or a declaration into the page that a film records.
  assert.equal(HIGHLIGHT, 'oklch(62% 0.15 70)');
  for (const good of ['oklch(55% 0.2 250)', '#1d4ed8', 'rgb(29, 78, 216 / 80%)', 'teal',
    'hsl(-10.5 40% 50%)', 'x'.repeat(64)]) {
    assert.equal(highlightOf(good), good, good);
  }
  for (const bad of [undefined, null, 7, ['red'], '', 'x'.repeat(65), "red'; rm -rf /'",
    'red;color:blue', 'url(javascript:alert(1))', 'red}body{display:none', 'red\\', 'red"',
    'red\nblue', '<b>red</b>', '-x']) {
    assert.equal(highlightOf(bad), HIGHLIGHT, JSON.stringify(bad));
    assert.equal(highlightOf(bad, null), null, JSON.stringify(bad));
  }
});

test('replay: a scroll brings a target into the window, in the page and in a dialog, and clicks nothing', { skip: NO_BROWSER }, async () => {
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><body><div style="height:3000px"></div><p id="low">low</p>
      <div style="height:3000px"></div><dialog style="height:300px;overflow:auto"><div
      style="height:2000px"></div><p id="deep">deep</p><div style="height:900px"></div></dialog>
      <script>window.clicks = 0; onclick = () => { clicks += 1; };
      const dialog = document.querySelector('dialog');</script></body></html>`);
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = new Browser(BROWSER, { origin });
  // seen reports whether the point at the centre of the element id shows that element.
  const seen = (page, id) => page.evaluate(`(() => { const one = document.getElementById('${id}');
    const box = one.getBoundingClientRect(); return document.elementFromPoint(box.left +
      box.width / 2, box.top + box.height / 2) === one; })()`);
  try {
    await browser.start(BROWSER_MS);
    const page = await browser.page({ origin });
    const act = (...actions) => replay.replay(page, actions, { base: origin, origin });
    assert.equal((await act({ do: 'open', url: '/' })).failure, null);
    assert.equal(await seen(page, 'low'), false);
    assert.equal((await act({ do: 'scroll', target: 'text=low' })).failure, null);
    assert.equal(await seen(page, 'low'), true);
    await page.evaluate('dialog.showModal()');
    assert.equal(await seen(page, 'deep'), false);
    assert.equal((await act({ do: 'scroll', target: '#deep' })).failure, null);
    assert.equal(await seen(page, 'deep'), true);
    assert.equal(await page.evaluate('clicks'), 0);
    assert.match((await replay.replay(page, [{ do: 'scroll', target: '#none' }],
      { base: origin, origin, actionMs: 300 })).failure.words,
    /^action 1 \(scroll to #none\) failed: no element of the target showed/);
  } finally {
    await browser.stop();
    server.close();
  }
});

test('a demo run has the window of the film: 1280 x 720 px, and a resize keeps the height', { skip: NO_BROWSER }, async () => {
  // Catches: a demo run in a higher window, which passes a text that the film cuts off.
  await paged((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><body>one</body>');
  }, async (page, origin) => {
    await page.goto(`${origin}/`);
    const size = () => page.evaluate('[innerWidth, innerHeight]');
    assert.deepEqual(await size(), [1280, 720]);
    await page.resize(390);
    assert.deepEqual(await size(), [390, 720]);
  });
});

test('replay: a scroll that the page undoes is done again, and fails when the page undoes it each time', { skip: NO_BROWSER }, async () => {
  // Catches: a scroll that passes while the app holds the page at its top after a change of the
  // route, so the text stays cut at the lower edge, or what is under a target that is whole in
  // the window stays below it.
  await paged((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><body style="margin:0"><a href="#" id="go">Terms</a><div id="app">
      </div><script>go.onclick = (event) => { event.preventDefault();
        const query = new URLSearchParams(location.search);
        app.innerHTML = '<div style="height:' + query.get('gap') + 'px"></div><p id="note" ' +
          'style="height:' + (query.get('high') || 112) + 'px">The note</p><div ' +
          'style="height:3000px"></div>';
        const end = performance.now() + Number(query.get('hold'));
        const hold = () => { if (performance.now() < end) { scrollTo(0, 0);
          requestAnimationFrame(hold); } };
        requestAnimationFrame(hold); };</script></body>`);
  }, async (page, origin) => {
    const act = (hold, gap, actionMs, high = 112) => replay.replay(page, [
      { do: 'open', url: `/?hold=${hold}&gap=${gap}&high=${high}` }, { do: 'click', target: '#go' },
      { do: 'wait', text: 'The note' }, { do: 'scroll', target: 'text=The note' }],
    { base: origin, origin, actionMs });
    // The second element is whole in the window at the top of the page, 152 px under its middle.
    for (const [gap, high] of [[600, 112], [360, 267]]) {
      assert.equal((await act(1000, gap, 5000, high)).failure, null);
      const { top, bottom, height } = await page.evaluate(`(() => { const box =
        note.getBoundingClientRect(); return { top: box.top, bottom: box.bottom,
          height: innerHeight }; })()`);
      assert.ok(top > 0 && bottom < height, `${top} to ${bottom} of ${height}`);
      assert.ok(Math.abs((top + bottom) / 2 - height / 2) < 2, `${top} to ${bottom}`);
    }
    // The page never lets go: the scroll fails with its cause, also when the element goes out of
    // the window. A click passes as before on an element whose middle still shows.
    for (const [gap, high] of [[900, 112], [600, 112], [360, 267]]) {
      assert.equal((await act(60000, gap, 800, high)).failure.words, 'action 4 (scroll to ' +
        'text=The note) failed: the page kept moving the element of the target for 0.8 s');
    }
    await page.click('#note', 800);
  });
});

test('replay: a scroll passes for a target that cannot stand in the middle or that the page keeps moving a little', { skip: NO_BROWSER }, async () => {
  // Catches: a scroll that asks for the exact middle, or for a page with no movement.
  await paged((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><style>body { margin: 0; overflow-anchor: none }
      @keyframes shake { to { transform: translate(12px, 12px) } }
      @keyframes along { from { transform: translateX(1200px) } to { transform: translateX(0) } }
      </style><p id="top">top</p><div id="feed"></div><div style="height:1500px"></div>
      <div id="shaken" style="animation:shake .1s infinite alternate">shaken</div>
      <div id="ticker" style="width:300px;animation:along 4s linear infinite">ticker</div>
      <div style="height:1500px"></div>
      <div style="height:300px;overflow:auto"><div style="height:900px"></div><p id="inner">inner
        </p><div style="height:20px"></div></div>
      <div style="height:2000px"><div id="sticky" style="position:sticky;top:0">sticky</div></div>
      <div id="tall" style="height:3000px">tall</div>
      <div style="width:400px;overflow:hidden"><div id="slides" style="width:1200px"><div
        id="slide" style="width:400px">slide</div></div></div>
      <p id="fed">fed</p><div style="height:1500px"></div><p id="end">end</p>
      <script>let at = 0;
        setInterval(() => { at = (at + 1) % 2; slides.style.marginLeft = -40 * at + 'px'; }, 300);
        if (location.search) setInterval(() => { const one = document.createElement('div');
          one.style.height = '300px'; feed.append(one); }, 150);</script>`);
  }, async (page, origin) => {
    for (const url of ['/', '/?feed']) {
      await page.goto(`${origin}${url}`);
      for (const id of ['top', 'end', 'inner', 'sticky', 'tall', 'shaken', 'ticker', 'slide',
        'fed']) {
        const done = await replay.replay(page, [{ do: 'scroll', target: `#${id}` }],
          { base: origin, origin, actionMs: 3000 });
        assert.equal(done.failure && done.failure.words, null, `${url} ${id}`);
      }
    }
  });
});

test('replay: a scroll passes beside a carousel that snaps back, an image that loads above and a header that shrinks', { skip: NO_BROWSER }, async () => {
  // Catches: a scroll that fails because the page changes a scroll position for a good reason.
  await paged((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><style>body { margin: 0 } #head { position: sticky; top: 0;
      height: 120px } #head.small { height: 60px } #row { width: 400px; overflow-x: auto }
      #row div { display: flex; width: 1600px } #row p { flex: none; width: 200px }</style>
      <div id="head"></div><div id="image"></div><div style="height:1500px"></div>
      <div id="row"><div><p>one</p><p>two</p><p id="three">three</p><p>four</p></div></div>
      <p id="low">low</p><div style="height:1500px"></div>
      <script>window.snaps = 0;
        row.onscroll = () => { const to = Math.round(row.scrollLeft / 200) * 200;
          if (row.scrollLeft !== to) { snaps += 1; row.scrollLeft = to; } };
        addEventListener('scroll', () => { head.className = scrollY > 0 ? 'small' : '';
          if (scrollY > 0) image.style.height = '150px'; });</script>`);
  }, async (page, origin) => {
    for (const id of ['low', 'three']) {
      await page.goto(`${origin}/`);
      const done = await replay.replay(page, [{ do: 'scroll', target: `#${id}` }],
        { base: origin, origin, actionMs: 3000 });
      assert.equal(done.failure && done.failure.words, null, id);
      const off = await page.evaluate(`(() => { const box = ${id}.getBoundingClientRect();
        return Math.abs(box.top + box.height / 2 - innerHeight / 2); })()`);
      assert.ok(off < 2, `${id} is ${off} px from the middle`);
    }
    assert.ok(await page.evaluate('snaps') > 0);
  });
});

test('browser: a click waits until its target stands still in the window, and clicks one that an endless animation moves', { skip: NO_BROWSER }, async () => {
  // Catches: a click that takes the place of a target which still moves, and so misses it.
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><html style="scroll-behavior:smooth"><body style="margin:0"><style>
      button { width: 60px; height: 30px } #far { margin: 1800px 0 }
      @keyframes bob { 50% { transform: translateY(-20px) } }
      #bob { animation: bob 1s infinite }
      #panel { position: fixed; top: 60px; right: 0; width: 280px;
        transform: translateX(100%); transition: transform .4s }</style>
      <button id="open">open</button><button id="bob">bob</button><button id="run"
      style="position:absolute;top:200px">run</button><button id="off"
      style="position:absolute;left:-900px">off</button><div id="panel"><button id="in">in
      </button></div><button id="far">far</button><script>window.hits = [];
      for (const one of document.querySelectorAll('button')) one.onclick = () => {
        hits.push(one.id); if (one.id === 'open') panel.style.transform = 'none'; };
      const began = performance.now(); (function hold() { scrollTo({ top: 0,
        behavior: 'instant' }); if (performance.now() - began < 500) requestAnimationFrame(hold);
      })(); let x = 0; (function run() { x = (x + 7) % 600;
        document.getElementById('run').style.left = x + 'px'; requestAnimationFrame(run); })();
      </script></body></html>`);
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = new Browser(BROWSER, { origin });
  try {
    await browser.start(BROWSER_MS);
    const page = await browser.page({ origin });
    await page.goto(`${origin}/`);
    for (const id of ['far', 'open', 'in', 'bob']) await page.click(`#${id}`, 3000);
    assert.deepEqual(await page.evaluate('hits'), ['far', 'open', 'in', 'bob']);
    await assert.rejects(page.click('#run', 500),
      { message: 'the element of the target did not stand still within 0.5 s' });
    await assert.rejects(page.click('#off', 500),
      { message: 'the element of the target did not come into the window within 0.5 s' });
    assert.equal(await page.evaluate('hits.length'), 4);
  } finally {
    await browser.stop();
    server.close();
  }
});

// paged calls work with a Page of the app of serve, a request handler, and its origin.
async function paged(serve, work) {
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  const app = await listen(serve, '127.0.0.1');
  const origin = `http://127.0.0.1:${app.port}`;
  const browser = new Browser(BROWSER, { origin });
  try {
    await browser.start(BROWSER_MS);
    await work(await browser.page({ origin }), origin);
  } finally {
    await browser.stop();
    app.server.closeAllConnections();
    app.server.close();
  }
}

// timed returns the seconds that work takes.
async function timed(work) {
  const began = Date.now();
  await work;
  return (Date.now() - began) / 1000;
}

test('browser: a wait does not run while the app has not answered, and runs beside polls and open streams', { skip: NO_BROWSER }, async () => {
  // Catches: a slow first load that uses up the wait of a step, and a page that polls, or keeps
  // a stream open, whose wrong text never fails.
  let boots = 0;
  await paged((req, res) => {
    const { pathname, search } = new URL(req.url, 'http://x');
    const html = (body) => { res.setHeader('Content-Type', 'text/html'); res.end(body); };
    if (pathname === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('data: 1\n\n');
    } else if (pathname === '/stream') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.write('first');
    } else if (pathname === '/never') {
      // Has no answer.
    } else if (pathname === '/held') {
      setTimeout(() => res.end('held'), search ? 1500 : 0);
    } else if (pathname === '/worker.js') {
      res.setHeader('Content-Type', 'text/javascript');
      res.end();
    } else if (pathname === '/late') {
      setTimeout(() => res.end('the late answer'), 2500);
    } else if (pathname === '/boot') {
      boots += 1;
      if (boots > 1) setTimeout(() => res.end(), 2000);
    } else if (pathname === '/hangs') {
      html('<script src="/never"></script>');
    } else if (pathname === '/next') {
      setTimeout(() => html('<p>the next page</p>'), 2500);
    } else {
      html(`<!doctype html><a href="/next">next</a><p id="out">out</p><script>const get = (url) =>
        fetch(url).then((one) => one.text()).then((text) => { out.textContent += text; });
        ({ '/slow': () => get('/late'), '/never-asked': () => {}, '/stuck': () => get('/never'),
          '/leaves': () => { fetch('/never', { method: 'POST', keepalive: true }); },
          '/boots': () => { fetch('/boot', { cache: 'no-store' }).then(() => {
            out.onclick = () => { out.textContent = 'taken'; }; }); },
          '/workers': () => { new Worker('/worker.js'); new SharedWorker('/worker.js'); },
          '/polls': () => { setInterval(() => get('/held'), 100); new EventSource('/events');
            fetch('/stream'); (async () => { for (let n = 1; ; n += 1) await get('/held?' + n); })();
          } })[location.pathname]();</script>`);
    }
  }, async (page, origin) => {
    const none = { message: 'the page showed no such text within 1 s' };
    // Comes first: the browser reports no end for the script of a worker.
    page.loadMs = 10000;
    await page.goto(`${origin}/workers`);
    const workers = await timed(assert.rejects(page.waitText('wrong', 1000), none));
    assert.ok(workers < 2, `${workers} s`);
    await page.goto(`${origin}/slow`);
    assert.ok(await timed(page.waitText('the late answer', 1000)) > 1.5);
    await page.click('text=next', 1000);
    assert.ok(await timed(page.waitText('the next page', 1000)) > 1.5);
    await page.goto(`${origin}/never-asked`);
    const quick = await timed(assert.rejects(page.waitText('wrong', 1000), none));
    assert.ok(quick < 2, `${quick} s`);
    await page.goto(`${origin}/polls`);
    const polls = await timed(assert.rejects(page.waitText('wrong', 1000), none));
    assert.ok(polls < 4, `${polls} s`);
    await assert.rejects(page.goto(`${origin}/hangs`, 1000), { message: 'the page did not load ' +
      'within 1 s, and the app had not answered GET /never for 1 s' });
    // The browser reports no end for a request that goes on after its document.
    await page.goto(`${origin}/leaves`);
    await page.goto(`${origin}/never-asked`);
    assert.ok(await timed(assert.rejects(page.waitText('wrong', 1000), none)) < 2);
    // A call that has no answer keeps a click for callMs at most, not for loadMs.
    page.callMs = 3000;
    await page.goto(`${origin}/stuck`);
    const click = await timed(page.click('#out', 1000));
    assert.ok(click > 2 && click < 6, `${click} s`);
    // The same call of the next document keeps a click for the time of the action at most.
    await page.goto(`${origin}/stuck?again`);
    const next = await timed(page.click('#out', 1000));
    assert.ok(next < 2.5, `${next} s`);
    // A call that hung once and answers on the next page still holds the click until then.
    for (const search of ['', '?again']) {
      await page.goto(`${origin}/boots${search}`);
      await page.click('#out', 5000);
    }
    assert.equal(await page.evaluate('out.textContent'), 'taken');
    // A request that has no answer stops the clock up to a limit, once.
    page.loadMs = 2000;
    await page.goto(`${origin}/stuck?token=1`);
    const stuck = await timed(assert.rejects(page.waitText('wrong', 1000), { message:
      'the page showed no such text within 1 s, and the app had not answered GET /never for 3 s' }));
    assert.ok(stuck > 2.5 && stuck < 5, `${stuck} s`);
    const again = await timed(assert.rejects(page.waitText('wrong', 1000)));
    assert.ok(again < 2, `${again} s`);
  });
});

test('browser: a click waits for the script of the page that takes it, also on a part that loads as it shows', { skip: NO_BROWSER }, async () => {
  // Catches: a click on a button that shows before the script of the page listens.
  await paged((req, res) => {
    if (req.url.startsWith('/part')) {
      res.setHeader('Content-Type', 'text/javascript');
      setTimeout(() => res.end(`document.getElementById('${req.url.slice(6)}').onclick = (event) =>
        { event.target.textContent += ' taken'; };`), 700);
      return;
    }
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><button id="one">one</button><div style="height:3000px"></div>
      <button id="two">two</button><script>addEventListener('load', () => { import('/part?one');
      new IntersectionObserver(([entry]) => { if (entry.isIntersecting) import('/part?two'); })
        .observe(two); });</script>`);
  }, async (page, origin) => {
    for (const marked of [false, true]) {
      if (marked) page.showMarks();
      await page.goto(`${origin}/?${marked}`);
      for (const id of ['one', 'two']) {
        await page.click(`#${id}`, 3000);
        assert.equal(await page.evaluate(`document.getElementById('${id}').textContent`),
          `${id} taken`);
      }
    }
  });
});

test('browser: a click waits for a script that sets up the page in many short parts', { skip: NO_BROWSER }, async () => {
  // Catches: a click between two parts of the start of a framework, which asks for nothing.
  await paged((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><button id="go">go</button><script>const { port1, port2 } =
      new MessageChannel(); const until = Date.now() + 2500; port1.onmessage = () => {
        const part = Date.now() + 5; while (Date.now() < part);
        if (Date.now() < until) port2.postMessage(0);
        else go.onclick = () => { go.textContent = 'taken'; }; }; port2.postMessage(0);</script>`);
  }, async (page, origin) => {
    await page.goto(`${origin}/`);
    await page.click('#go', 10000);
    assert.equal(await page.evaluate('go.textContent'), 'taken');
  });
});

test('film: the picture before a click shows the page once it has loaded', { skip: NO_BROWSER }, async () => {
  await paged((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    if (req.url === '/rest') setTimeout(() => res.end('the rest'), 1000);
    else if (req.url === '/busy') {
      res.end(`<!doctype html><button id="go">go</button><p id="out"></p><script>(function draw() {
        const until = performance.now() + 40; while (performance.now() < until);
        requestAnimationFrame(draw); })();</script>`);
    }
    else res.end(`<!doctype html><button id="go">go</button><p id="out"></p><script>
      fetch('/rest').then((one) => one.text()).then((text) => { out.textContent = text; });
      </script>`);
  }, async (page, origin) => {
    const seen = [];
    page.before = async () => { seen.push(await page.evaluate('out.textContent')); };
    const done = await replay.replay(page, [{ do: 'open', url: '/' },
      { do: 'click', target: '#go' }], { base: `${origin}/`, origin });
    assert.equal(done.failure, null);
    assert.deepEqual(seen, ['the rest']);
    // A page that is never idle gets one wait for it, not one more in the click.
    let waits = 0;
    const quiet = page.quiet.bind(page);
    page.quiet = (ms) => { waits += 1; return quiet(ms); };
    for (const [url, expected] of [['/', 2], ['/busy', 1]]) {
      waits = 0;
      const { failure } = await replay.replay(page, [{ do: 'open', url },
        { do: 'click', target: '#go' }], { base: `${origin}/`, origin, actionMs: 2000 });
      assert.equal(failure, null);
      assert.equal(waits, expected);
    }
  });
});

test('browser: a click waits until its target is not covered, and else names what covers it', { skip: NO_BROWSER }, async () => {
  // Catches: a click on a bar that stands still behind the header, which opens the link above.
  await paged((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><style>body { margin: 0 } .over { position: absolute; inset: 0 }
      .box { display: block; position: relative; height: 40px; width: 300px } button { height: 40px }
      header { position: fixed; top: 0; left: 0; right: 0; height: 60px; z-index: 2; background:
        #ccc } #bar { position: fixed; top: 60px; left: 0; right: 0; height: 60px;
        transform: translateY(-100%); transition: transform .3s; z-index: 1 }</style>
      <header><a href="#home" class="over" aria-label="Home of the shop">Home</a></header>
      <div id="bar" inert><button id="add">add</button></div><main style="padding-top:140px">
      <div class="box"><button id="icon"><svg width="40" height="30"><rect width="40"
        height="30"/></svg></button></div>
      <div class="box"><input id="named"><label for="named" class="over">Name</label></div>
      <label class="box"><input type="checkbox" id="check" style="position:absolute;left:9px">
        <span id="track" class="over">On</span></label>
      <div class="box"><p id="card">Card</p><a href="#card" class="over"></a></div>
      <div class="box"><button id="clear">clear</button><i class="over"
        style="pointer-events:none"></i></div>
      <div class="box"><button id="half" style="width:300px">half</button><i class="over"
        style="left:100px;right:100px"></i></div>
      <div class="box"><x-button id="host"></x-button></div>
      <div class="box"><input id="pick" style="width:290px;opacity:0"><span class="over">Alpha
        </span></div>
      <div class="box"><div id="menu" style="position:absolute;opacity:0;pointer-events:none">
        <button id="delete">delete</button></div></div>
      <iframe id="frame" srcdoc="<body>frame"></iframe>
      <div class="box"><button id="under">under</button><input class="over" value="typed words">
        </div></main>
      <script>window.hits = []; host.attachShadow({ mode: 'open' }).innerHTML =
        '<button>shadow</button>'; addEventListener('click', (event) => {
          hits.push(event.target.closest('[id], a').id || event.target.closest('a').hash); });
      if (location.search) setTimeout(() => { bar.inert = false; bar.style.transform = 'none'; },
        800);</script>`);
  }, async (page, origin) => {
    await page.goto(`${origin}/`);
    await assert.rejects(page.click('#add', 500), { message: 'the element of the target is ' +
      'covered by <a> (Home of the shop) after 0.5 s' });
    await assert.rejects(page.click('#under', 500), { message: 'the element of the target is ' +
      'covered by <input> after 0.5 s' });
    assert.deepEqual(await page.evaluate('hits'), []);
    // A scroll needs no click.
    await page.locate('#under', 500);
    await page.goto(`${origin}/?slides`);
    const ids = ['add', 'icon', 'named', 'clear', 'half', 'host'];
    for (const id of ids) await page.click(`#${id}`, 10000);
    assert.deepEqual((await page.evaluate('hits')).filter((one) => ids.includes(one)), ids);
    await page.type('#named', 'Ada', 10000);
    assert.equal(await page.evaluate('named.value'), 'Ada');
    // The widget of a field draws its value over the field, and gives the field the focus.
    await page.evaluate('pick.nextSibling.onclick = () => pick.focus()');
    await page.type('#pick', 'Be', 10000);
    assert.equal(await page.evaluate('pick.value'), 'Be');
    // A closed menu takes no click, and one that opens late gets the click once it is open.
    await assert.rejects(page.click('#delete', 500), { message:
      'the element of the target took no click within 0.5 s' });
    await page.evaluate(`void setTimeout(() => { menu.style.opacity = 1;
      menu.style.pointerEvents = 'auto'; }, 1500)`);
    await page.click('#delete', 10000);
    assert.equal(await page.evaluate('hits.pop()'), 'delete');
    for (const checked of [true, false]) {
      await page.click(checked ? '#check' : 'text=On', 10000);
      assert.equal(await page.evaluate('check.checked'), checked);
    }
    await page.click('#frame', 10000);
    await page.click('text=Card', 10000);
    assert.equal(await page.evaluate('location.hash'), '#card');
  });
});

test('browser: a click, a type and a scroll reach a target that the page replaces as it scrolls', { skip: NO_BROWSER }, async () => {
  // Catches: a click at 0,0, the place of an element that is no longer in the page.
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><body style="margin:0"><button id="home" style="position:fixed;
      left:0;top:0" onclick="hits.push('home')">home</button><div style="height:1500px"></div>
      <div id="list"></div><div style="height:1500px"></div><script>window.hits = [];
      const draw = () => { const kept = document.getElementById('name');
        list.innerHTML = '<button id="go">go</button><input id="name">';
        if (kept) document.getElementById('name').value = kept.value;
        go.onclick = () => hits.push('go'); };
      draw(); addEventListener('scroll', draw);
      if (location.search) setInterval(draw, 50);</script></body>`);
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = new Browser(BROWSER, { origin });
  try {
    await browser.start(BROWSER_MS);
    const page = await browser.page({ origin });
    await page.goto(`${origin}/`);
    await page.click('#go', 3000);
    await page.evaluate('scrollTo(0, 0)');
    await page.type('#name', 'Ada', 3000);
    assert.equal(await page.evaluate('document.getElementById("name").value'), 'Ada');
    await page.goto(`${origin}/?often`);
    await page.click('text=go', 3000);
    assert.deepEqual(await page.evaluate('hits'), ['go']);
    await page.evaluate('scrollTo(0, 0)');
    const at = await page.locate('#go', 3000);
    assert.ok(at.y > 300 && at.y < 420, String(at.y));
  } finally {
    await browser.stop();
    server.close();
  }
});

test('a page with marks draws the cursor and a ring at a click, which take no click and show in no picture', { skip: NO_BROWSER }, async () => {
  // Catches: marks that catch the click, move the page, reach a check's selector or text, show
  // in a picture for a check, or take a colour that the browser does not read.
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  const app = await listen((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><html><body style="margin:0"><div id="go" ' +
      'style="width:200px;height:80px;background:#ddd" onclick="this.textContent=\'hit \' + ' +
      '(Number(this.textContent.split(\' \')[1] || 0) + 1)">go</div><a id="next" href="/again" ' +
      'style="display:block;width:100px;height:30px">next</a></body></html>');
  }, '127.0.0.1');
  const origin = `http://127.0.0.1:${app.port}`;
  const browser = new Browser(BROWSER, { origin });
  const marks = `(() => { const m = window[Symbol.for('qory.marks')]; if (!m) return null;
    const ring = m.root.querySelector('div');
    return { last: document.documentElement.lastElementChild === m.host,
      element: m.host.localName, hidden: m.host.getAttribute('aria-hidden'),
      open: m.host.matches(':popover-open'),
      pointer: getComputedStyle(m.host).pointerEvents, position: getComputedStyle(m.host).position,
      visibility: getComputedStyle(m.host).visibility,
      cursor: [m.cursor.style.left, m.cursor.style.top],
      ring: ring && ring.style.borderColor }; })()`;
  try {
    await browser.start(BROWSER_MS);
    const page = await browser.page({ origin });
    await page.goto(`${origin}/`);
    const before = await page.screenshot();
    // No marks without showMarks, as in a sign-in, pictures and pages.
    await page.click('#go', 2000);
    assert.equal(await page.evaluate(marks), null);
    page.showMarks('oklch(55% 0.2 250)');
    await page.click('text=hit 1', 2000);
    const drawn = await page.evaluate(marks);
    assert.deepEqual({ ...drawn, ring: undefined }, { last: true, element: 'qory-marks',
      hidden: 'true', open: true, pointer: 'none', position: 'fixed', visibility: 'visible',
      cursor: ['98.75px', '38.75px'], ring: undefined });
    assert.equal(await page.evaluate('document.querySelectorAll("div").length'), 1);
    assert.match(drawn.ring, /oklch\(0\.55 0\.2 250\)|oklch\(55% 0\.2 250\)/);
    // The click reached the element under the marks, and no check sees them.
    assert.equal(await page.evaluate('document.getElementById("go").textContent'), 'hit 2');
    assert.equal(await page.evaluate('document.body.innerText.trim()'), 'hit 2\nnext');
    assert.equal(await page.visible('text=hit 2'), true);
    // The ring is gone once it faded; the cursor stays, and a picture for a check has neither.
    await new Promise((resolve) => { setTimeout(resolve, 1000); });
    assert.equal((await page.evaluate(marks)).ring, null);
    await page.evaluate('document.getElementById("go").textContent = "go"');
    assert.deepEqual(await page.screenshot(), before);
    assert.equal((await page.evaluate(marks)).visibility, 'visible');
    assert.notDeepEqual(await page.screenshot('png', { marks: true }), before);
    // A colour that the browser does not read gives the harness's.
    page.showMarks('notacolour');
    await page.click('#go', 2000);
    assert.match((await page.evaluate(marks)).ring,
      /oklch\(0\.62 0\.15 70\)|oklch\(62% 0\.15 70\)/);
    page.showMarks('red;color:blue');
    assert.equal(page.marks, HIGHLIGHT);
    // A click that opens another page waits until the ring has spread, and the new page has
    // the cursor where the click was.
    const loads = page.loads;
    const began = Date.now();
    await page.click('#next', 2000);
    assert.ok(Date.now() - began >= 250, `${Date.now() - began} ms`);
    for (let tries = 0; tries < 50 && page.loads === loads; tries += 1) {
      await new Promise((resolve) => { setTimeout(resolve, 100); });
    }
    await new Promise((resolve) => { setTimeout(resolve, 300); });
    assert.equal(await page.evaluate('location.pathname'), '/again');
    assert.deepEqual((await page.evaluate(marks)).cursor, ['48.75px', '93.75px']);
    await page.close();
  } finally {
    await browser.stop();
    app.server.close();
  }
});

test('the marks of a page paint above a modal dialog that opens before a click', { skip: NO_BROWSER }, async () => {
  // Catches: marks under a modal dialog or a popover of the page, which paint above any
  // z-index.
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  const app = await listen((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><html><body style="margin:0"><button id="open" ' +
      'onclick="document.getElementById(\'d\').showModal()">open</button><dialog id="d" ' +
      'style="width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;' +
      'border:0;background:#fff"><button id="inside">inside</button></dialog></body></html>');
  }, '127.0.0.1');
  const origin = `http://127.0.0.1:${app.port}`;
  const browser = new Browser(BROWSER, { origin });
  try {
    await browser.start(BROWSER_MS);
    const page = await browser.page({ origin });
    await page.goto(`${origin}/`);
    page.showMarks();
    await page.click('#open', 2000);
    assert.equal(await page.evaluate('document.getElementById("d").open'), true);
    await page.click('#inside', 2000);
    await new Promise((resolve) => { setTimeout(resolve, 1000); });
    // The dialog covers the window, so the cursor shows only when the marks are above it.
    assert.notDeepEqual(await page.screenshot('png', { marks: true }), await page.screenshot());
    await page.close();
  } finally {
    await browser.stop();
    app.server.close();
  }
});

test('a click of a film reaches an element that moved while its ring spread', { skip: NO_BROWSER }, async () => {
  // Catches: a click at the place that the element had before the wait of the ring.
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  const app = await listen((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><html><body style="margin:0"><button id="arm" onclick="' +
      'setTimeout(() => { document.getElementById(\'t\').style.marginTop = \'200px\'; }, 100)">' +
      'arm</button><button id="t" style="display:block" onclick="this.textContent=\'hit\'">' +
      'target</button></body></html>');
  }, '127.0.0.1');
  const origin = `http://127.0.0.1:${app.port}`;
  const browser = new Browser(BROWSER, { origin });
  try {
    await browser.start(BROWSER_MS);
    const page = await browser.page({ origin });
    await page.goto(`${origin}/`);
    page.showMarks();
    await page.click('#arm', 2000);
    await page.click('#t', 2000);
    assert.equal(await page.evaluate('document.getElementById("t").textContent'), 'hit');
    await page.close();
  } finally {
    await browser.stop();
    app.server.close();
  }
});

// stripped returns a browser that runs BROWSER without each flag that starts with one of
// prefixes, and with the flags of more, so that a control shows what the guard of a flag
// stops.
function stripped(prefixes, more = []) {
  const drop = prefixes.length ? `for one do shift; case "$one" in ` +
    `${prefixes.map((one) => `${one}*`).join('|')}) ;; *) set -- "$@" "$one" ;; esac; done\n`
    : '';
  return fakeBrowser(checkout(), `${drop}exec '${BROWSER}' ${more.join(' ')} "$@"`).file;
}

// The flag of the guard that sends each request of the page outside the app to the dead
// proxy, which also stops a TURN connection over TCP and a QUIC packet.
const PROXY = ['--proxy-server='];

// heard starts a listener of kind udp or tcp on 127.0.0.1 and resolves to { text, count }:
// the text of reachOut for the browser that bin(port) returns and the code that code(port)
// returns, and the number of UDP packets or TCP connections that the listener got.
async function heard(kind, bin, code) {
  let count = 0;
  let listener;
  if (kind === 'udp') {
    listener = dgram.createSocket('udp4');
    listener.on('message', () => { count += 1; });
    await new Promise((resolve) => { listener.bind(0, '127.0.0.1', resolve); });
  } else {
    listener = net.createServer((socket) => {
      count += 1;
      socket.destroy();
    });
    await new Promise((resolve) => { listener.listen(0, '127.0.0.1', resolve); });
  }
  const { port } = listener.address();
  try {
    const text = await reachOut(bin(port), code(port));
    return { text, count };
  } finally {
    listener.close();
  }
}

// gather returns the code of a page that gathers the candidates of a WebRTC connection with
// iceServer for 3 s.
const gather = (iceServer, more = '') => `async () => {
  const connection = new RTCPeerConnection({ iceServers: [${iceServer}]${more} });
  connection.createDataChannel('demo');
  await connection.setLocalDescription(await connection.createOffer());
  await new Promise((resolve) => { setTimeout(resolve, 3000); });
  connection.close();
  return 'done';
}`;

test('preflight: a WebRTC connection of a page sends no UDP packet to a STUN server', { skip: NO_BROWSER }, async () => {
  const stun = (port) => gather(`{ urls: 'stun:127.0.0.1:${port}' }`);
  // The control: without --webrtc-ip-handling-policy, Chrome 157 on macOS and Chromium 153 on
  // Linux send 4 STUN requests to the server within the 3 s.
  const control = await heard('udp', () => stripped(['--webrtc-ip-handling-policy=']), stun);
  assert.equal(control.text, 'done');
  assert.ok(control.count > 0, 'the control sent no STUN request');
  const guarded = await heard('udp', () => BROWSER, stun);
  assert.deepEqual(guarded, { text: 'done', count: 0 });
});

test('preflight: a WebRTC connection of a page opens no TCP connection to a TURN server', { skip: NO_BROWSER }, async () => {
  const turn = (port) => gather(`{ urls: 'turn:127.0.0.1:${port}?transport=tcp', ` +
    "username: 'demo', credential: 'demo-pass' }", ", iceTransportPolicy: 'relay'");
  // The control: without --proxy-server, the browser connects to the TURN server.
  const control = await heard('tcp', () => stripped(PROXY), turn);
  assert.equal(control.text, 'done');
  assert.ok(control.count > 0, 'the control opened no connection to the TURN server');
  const guarded = await heard('tcp', () => BROWSER, turn);
  assert.deepEqual(guarded, { text: 'done', count: 0 });
});

test('preflight: WebTransport and HTTP/3 of a page send no QUIC packet', { skip: NO_BROWSER }, async () => {
  // A WebTransport session, which runs over HTTP/3, sends QUIC packets to the server.
  const session = (port) => `async () => {
    const session = new WebTransport('https://127.0.0.1:${port}/');
    await Promise.race([session.ready.catch(() => {}),
      new Promise((resolve) => { setTimeout(resolve, 3000); })]);
    try { session.close(); } catch {}
    return 'done';
  }`;
  // A fetch uses HTTP/3 only after a response of the origin offers it, which the proxy stops;
  // --origin-to-force-quic-on makes the browser use HTTP/3 at once, as after such a response.
  const fetched = (port) => `async () => fetch('https://127.0.0.1:${port}/', ` +
    "{ mode: 'no-cors' }).then(() => 'done', () => 'done')";
  const quic = (port) => `--origin-to-force-quic-on=127.0.0.1:${port}`;
  // The controls: without --proxy-server, the browser sends QUIC packets to the server.
  const controls = [await heard('udp', () => stripped(PROXY), session),
    await heard('udp', (port) => stripped(PROXY, [quic(port)]), fetched)];
  for (const control of controls) {
    assert.equal(control.text, 'done');
    assert.ok(control.count > 0, 'the control sent no QUIC packet');
  }
  assert.deepEqual(await heard('udp', () => BROWSER, session), { text: 'done', count: 0 });
  assert.deepEqual(await heard('udp', (port) => stripped([], [quic(port)]), fetched),
    { text: 'done', count: 0 });
});

test('preflight: a page cannot look up another host name', { skip: NO_BROWSER }, async () => {
  const got = [];
  const other = await listen((req, res) => {
    got.push(`${req.headers.host.split(':')[0]} ${req.url}`);
    res.end('other');
  }, '127.0.0.1');
  const reach = (host) => `fetch('http://${host}:${other.port}/' + '${host}', ` +
    "{ mode: 'no-cors' }).then(() => 'reached', () => 'failed')";
  const code = `async () => [await ${reach('localhost')}, await ${reach('127.0.0.1')}, ` +
    "'done'].join(' ')";
  const proxy = ['--proxy-server=', '--proxy-bypass-list='];
  try {
    // The control: with no proxy flags and no --host-resolver-rules, both requests reach the
    // other server.
    assert.equal(await reachOut(stripped([...proxy, '--host-resolver-rules=']), code),
      'reached reached done');
    assert.deepEqual(got, ['localhost /localhost', '127.0.0.1 /127.0.0.1']);
    got.length = 0;
    // With no proxy flags, only the lookup of the name stops the request, and the request to
    // the address of 127.0.0.1 reaches the other server.
    assert.equal(await reachOut(stripped(proxy), code), 'failed reached done');
    assert.deepEqual(got, ['127.0.0.1 /127.0.0.1']);
  } finally {
    other.server.close();
  }
});

// ---- film: the film or the pictures of a scenario, and the pictures of pages -----------------

const { capture } = require(path.join(SKILL, 'lib/capture.cjs'));
const filmVerb = require(path.join(SKILL, 'verbs/film.cjs'));

// pushed writes the demo scripts of scripts into root as version 1 of each, and index.json.
function pushed(root, scripts) {
  for (const one of scripts) {
    const dir = path.join(root, 'demo-script', one.scenario, 'v1');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${one.scenario}.json`), JSON.stringify(one));
  }
  fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ artifacts: scripts
    .map((one) => entry(one.scenario, [[1]])) }));
}

// scenario returns a demo script that signs in, with the steps of the actions in lists.
const scenario = (id, ...lists) => ({ ...script(id, SIGN_IN),
  steps: lists.map((actions, at) => ({ step: at + 1, title: `Step ${at + 1} of ${id}.`,
    expected: 'Seen.', actions })) });

const CLOCK = [[{ do: 'open', url: '/clock' }, { do: 'wait', text: 'Start' }],
  [{ do: 'wait', text: 'Done', timeout_ms: 5000 }]];
const ORDERS = [[{ do: 'open', url: '/orders' }, { do: 'wait', text: 'Order 1042' }]];

// filming returns a checkout with the pushed scripts and the dependencies of call, for a build
// plan with the serve row of the app.
async function filming(scripts) {
  const here = checkout();
  assert.equal(childProcess.spawnSync('git', ['-C', here.dir, 'init', '-q']).status, 0);
  pushed(here.root, scripts);
  const port = await freePort();
  const plan = pinnedPlan([`App address: \`http://127.0.0.1:${port}/\``], 'node app/server.cjs');
  const env = { ...process.env, APP_PORT: String(port), APP_SECRET: 'parcel-blue-41',
    DEMO_PASSWORD: 'parcel-blue-41' };
  const deps = { cwd: here.dir, artifacts: [here.root], env, preflight: { browsers: [BROWSER],
    startMs: 10000, actionMs: 3000, signedInMs: 3000, browserMs: BROWSER_MS } };
  return { ...here, plan, deps };
}

// probe returns the width, height and duration in seconds of the film file.
function probe(file) {
  const got = childProcess.spawnSync(FFPROBE, ['-v', 'error', '-show_entries',
    'stream=width,height:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  const data = JSON.parse(got.stdout);
  return { width: data.streams[0].width, height: data.streams[0].height,
    seconds: Number(data.format.duration) };
}

// filesOf returns the files in dir, sorted, without the frames that film keeps for film frames.
const filesOf = (dir) => fs.readdirSync(dir).filter((one) => !/^f\d{6}\.jpg$/.test(one)).sort();

test('film: two scenarios make two films', { skip: NO_FILM }, async () => {
  const here = await filming([scenario('scenario-1', ...CLOCK),
    scenario('scenario-2', ...ORDERS)]);
  const film = path.join(here.root, '.film');
  const one = call(['film', 'scenario-1', '--artifacts', here.plan], here.deps);
  assert.equal(one.status, 0, one.out + one.err);
  assert.equal(one.out.trim(), 'Filmed scenario-1: 2 steps in .film/scenario-1/scenario-1.mp4, ' +
    'with the captions scenario-1.vtt.');
  const two = call(['film', 'scenario-2', '--artifacts', here.plan], here.deps);
  assert.equal(two.status, 0, two.out + two.err);
  // Each folder has only its files: no list of frames stays, and at most two frames a step.
  assert.deepEqual(filesOf(path.join(film, 'scenario-1')),
    ['scenario-1.mp4', 'scenario-1.vtt', 'shots.json']);
  assert.ok(fs.readdirSync(path.join(film, 'scenario-1')).length <= 3 + 4);
  assert.deepEqual(filesOf(path.join(film, 'scenario-2')),
    ['scenario-2.mp4', 'scenario-2.vtt', 'shots.json']);
  // A film has the frame of 1280 x 720, and runs from step 1 to the end at real speed: the
  // page changes 1.5 s after its load, then the film holds the last frame for 3 s.
  const clock = probe(path.join(film, 'scenario-1', 'scenario-1.mp4'));
  assert.deepEqual([clock.width, clock.height], [1280, 720]);
  const vtt = fs.readFileSync(path.join(film, 'scenario-1', 'scenario-1.vtt'), 'utf8');
  const cues = [...vtt.matchAll(/^(\d\d:\d\d:\d\d\.\d{3}) --> (\d\d:\d\d:\d\d\.\d{3})$/gm)];
  assert.equal(cues.length, 2);
  assert.equal(cues[0][1], '00:00:00.000');
  assert.equal(cues[0][2], cues[1][1]);
  const seconds = (time) => Number(time.slice(6)) + 60 * Number(time.slice(3, 5));
  assert.ok(seconds(cues[1][2]) > 6.4, vtt);
  assert.ok(Math.abs(clock.seconds - seconds(cues[1][2])) < 0.15, `${clock.seconds} s, ${vtt}`);
  assert.ok(vtt.includes('\nStep 2 of scenario-1.\n'), vtt);
  // The film shows the change of the page: its frames at 0.1 s and in its last 0.3 s differ.
  const frame = (...seek) => childProcess.spawnSync(FFMPEG, ['-v', 'error', ...seek, '-i',
    path.join(film, 'scenario-1', 'scenario-1.mp4'), '-frames:v', '1', '-f', 'image2pipe',
    '-vcodec', 'png', '-'], { maxBuffer: 10 * 1024 * 1024 }).stdout;
  assert.notDeepEqual(frame('-ss', '0.1'), frame('-sseof', '-0.3'));
  // A film opens on step 1: the sign-in is no part of it, and neither is a password.
  assert.ok(!vtt.includes('Sign in'), vtt);
});

test('film: a step that fails keeps no film, and the first line names the step', { skip: NO_FILM }, async () => {
  const here = await filming([scenario('scenario-1', ORDERS[0],
    [{ do: 'click', target: '#nothing' }])]);
  const done = call(['film', 'scenario-1', '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 1, done.out + done.err);
  const lines = done.out.trim().split('\n');
  assert.match(lines[0], /step 2/);
  assert.match(lines[1], /^ {2}action 1 \(click #nothing\) failed: /);
  assert.equal(lines.at(-1), 'Stored no film: it failed in step 2.');
  assert.ok(!fs.existsSync(path.join(here.root, '.film', 'scenario-1')));
});

test('film frames: a result that the next open of the step hides is in the picture before it', { skip: NO_FILM }, async () => {
  const here = await filming([scenario('scenario-1', [...CLOCK[0], ...CLOCK[1],
    ...ORDERS[0]])]);
  const done = call(['film', 'scenario-1', '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  const frames = call(['film', 'frames', 'scenario-1'], here.deps);
  assert.equal(frames.status, 0, frames.out + frames.err);
  const dir = path.join(here.root, '.film', 'scenario-1');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'shots.json'), 'utf8'))
    .map(({ step, name }) => [step, name]),
  [[1, 'start.png'], [1, 'before-4.jpg'], [1, 'reached.png']]);
  // The picture has the words of the clock, and not those of the orders after it.
  const grey = (name) => childProcess.spawnSync(FFMPEG, ['-v', 'error', '-i',
    path.join(dir, 'frames', name), '-f', 'rawvideo', '-pix_fmt', 'gray', '-']).stdout;
  const [before, reached] = [grey('step-1-before-4.jpg'), grey('step-1-reached.png')];
  assert.equal(before.length, 1280 * 720);
  assert.ok(before.some((value) => value < 80));
  assert.ok(before.some((value, at) => Math.abs(value - reached[at]) > 150));
});

test('film steps: films the demo scripts of the inputs against the running app, into the output folder', { skip: NO_FILM }, async () => {
  // Catches: a step film that starts the app again, which fails as another process answers at
  // the address, or that leaves the frames of the capture in the output folder that qory copies.
  const here = await filming([]);
  const app = childProcess.spawn(process.execPath, ['app/server.cjs'],
    { cwd: here.dir, env: here.deps.env, stdio: 'ignore' });
  const address = `http://127.0.0.1:${here.deps.env.APP_PORT}/`;
  try {
    for (let tries = 0; tries < 50; tries += 1) {
      const up = await new Promise((resolve) => http.get(address, (response) => {
        response.resume();
        resolve(true);
      }).on('error', () => resolve(false)));
      if (up) break;
      await new Promise((resolve) => { setTimeout(resolve, 100); });
    }
    const inputs = path.join(tmp, `inputs-${++folders}`);
    for (const one of [scenario('scenario-1', ...CLOCK),
      scenario('scenario-2', ...ORDERS)]) {
      const file = path.join(inputs, 'demo-script', one.scenario, 'v1', `${one.scenario}.json`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(one));
    }
    const output = path.join(tmp, `output-${++folders}`);
    fs.mkdirSync(output);
    // qory gives the step the run variable AGENT_DEMO_PASSWORD, which the sign-in types as
    // DEMO_PASSWORD.
    const { DEMO_PASSWORD: password, ...rest } = here.deps.env;
    // The highlight is the one that lock writes into the command of the step.
    const done = call(['film', 'steps', '--highlight', 'oklch(55% 0.2 250)'], { ...here.deps,
      env: { ...rest,
      AGENT_DEMO_PASSWORD: password, QORY_APP_ADDRESS: address, QORY_STEP_INPUTS: inputs,
      QORY_STEP_OUTPUT: output } });
    assert.equal(done.status, 0, done.out + done.err);
    const result = JSON.parse(fs.readFileSync(path.join(here.dir, '.qory', 'film-steps.json'),
      'utf8'));
    assert.deepEqual(result.scenarios.map((one) => [one.scenario, one.status]),
      [['scenario-1', 0], ['scenario-2', 0]], done.out);
    assert.match(result.scenarios[0].output, /^Filmed scenario-1: 2 steps in .*\.vtt\.\n/);
    // The output has the one film and the frames of each scenario, and no film of a scenario.
    const film = path.join(output, 'scenario-1');
    assert.deepEqual(fs.readdirSync(film), ['frames']);
    assert.deepEqual(fs.readdirSync(path.join(film, 'frames')).sort(), ['step-1-reached.png',
      'step-1-start.png', 'step-2-reached.png', 'step-2-start.png']);
    assert.deepEqual(fs.readdirSync(path.join(output, 'scenario-2')), ['frames']);
    assert.equal(result.demo.status, 0, result.demo.output);
    assert.match(result.demo.output, /^Made demo\.mp4 of 2 demo scenarios: \d+ s, 0\.\d MiB encoded\.\n$/);
    assert.deepEqual(fs.readdirSync(output).sort(),
      ['demo.json', 'demo.mp4', 'demo.vtt', 'scenario-1', 'scenario-2']);
    const { length_ms: length } = JSON.parse(fs.readFileSync(path.join(output, 'demo.json')));
    assert.ok(Math.abs(probe(path.join(output, 'demo.mp4')).seconds - length / 1000) < 0.04);
  } finally {
    app.kill();
  }
});

// parted runs film steps with four scenarios of two steps each and no app: a runner stands in for
// the replay. It gives each a film of 4 s, green and then blue, but fails those of failed, a map of
// an id to the result of its run. It returns the checkout of filming, the scripts, the output
// folder and the result of the step.
async function parted({ failed = {}, ...preflightOf } = {}) {
  const colours = fs.mkdtempSync(path.join(tmp, 'colours-'));
  for (const colour of ['green', 'blue']) {
    assert.equal(childProcess.spawnSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i',
      `color=${colour}:s=1280x720,noise=alls=${preflightOf.noise || 0}`, '-frames:v', '1',
      path.join(colours, `${colour}.jpg`)]).status, 0);
  }
  const runner = path.join(colours, 'runner.cjs');
  fs.writeFileSync(runner, `const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
let result = { app: { started: false, ran: false, why: null }, signIns: [], part: 'the browser' };
if (spec.serve) {
  const { dir } = spec.runs[0].capture;
  const name = require('path').basename(dir);
  const files = ['green', 'blue'].map((colour, at) => {
    const file = 'f00000' + (at + 1) + '.jpg';
    fs.copyFileSync('${colours}/' + colour + '.jpg', dir + '/' + file);
    return { file, at: at * 2010 };
  });
  const capture = { kind: 'film', frames: files, starts: [0, 2010], end: 4000, waits: [] };
  const failed = (${JSON.stringify(failed)})[name];
  const run = failed ? { ok: false, outside: null, ...failed }
    : { ok: true, step: null, why: null, outside: null, capture };
  result = { app: { started: true, ran: false, why: null }, signIns: [], runs: [run],
    unfinished: null };
}
fs.writeFileSync(spec.resultFile, JSON.stringify(result), { flag: 'wx' });
`);
  const here = await filming([]);
  const inputs = path.join(tmp, `inputs-${++folders}`);
  const scripts = ['scenario-1', 'scenario-2', 'scenario-3', 'scenario-4'].map((id) => (
    { ...scenario(id, ...ORDERS, ...ORDERS), title: `Title --> of ${id}`,
      stand_ins: id === 'scenario-2' ? [{ system: 'payment service', steps: [1, 2] }] : [] }));
  for (const one of scripts) {
    const file = path.join(inputs, 'demo-script', one.scenario, 'v1', `${one.scenario}.json`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(one));
  }
  const output = path.join(tmp, `output-${++folders}`);
  fs.mkdirSync(output);
  const done = call(['film', 'steps'], { ...here.deps, env: { ...here.deps.env,
    QORY_APP_ADDRESS: 'http://127.0.0.1:9/', QORY_STEP_INPUTS: inputs, QORY_STEP_OUTPUT: output },
  preflight: { ...here.deps.preflight, runner, ...preflightOf } });
  assert.equal(done.status, 0, done.out + done.err);
  return { ...here, scripts, output, result: JSON.parse(fs.readFileSync(path.join(here.dir,
    '.qory', 'film-steps.json'), 'utf8')) };
}

test('film steps: the film of a work item has a screen and a film for each scenario', { skip: NO_FILM }, async () => {
  // Catches: times that are not those of the joined film, and cues that overlap.
  const { output, result } = await parted();
  assert.deepEqual(result.scenarios.map((one) => one.status), [0, 0, 0, 0]);
  assert.deepEqual(result.failed_scenarios, []);
  assert.equal(result.demo.status, 0, result.demo.output);
  // Each part is a screen of 4 s and a film of 4 s with 2 s more for each of its 2 steps.
  const data = JSON.parse(fs.readFileSync(path.join(output, 'demo.json'), 'utf8'));
  assert.deepEqual(data, { length_ms: 48000,
    scenarios: ['scenario-1', 'scenario-2', 'scenario-3', 'scenario-4'].map((id, at) => ({ scenario: id,
      start_ms: at * 12000, steps: [{ start_ms: at * 12000 + 4000, reached_ms: at * 12000 + 7960 },
        { start_ms: at * 12000 + 8010, reached_ms: at * 12000 + 11960 }] })) });
  assert.equal(probe(path.join(output, 'demo.mp4')).seconds, 48);
  const vtt = fs.readFileSync(path.join(output, 'demo.vtt'), 'utf8');
  assert.match(vtt, /^WEBVTT\n\n1\n00:00:00\.000 --> 00:00:04\.000\nScenario 1 of 4: Title → of scenario-1\n\n2\n00:00:04\.000 --> 00:00:08\.010\nStep 1 of scenario-1\.\n/);
  assert.match(vtt, /\n00:00:12\.000 --> 00:00:16\.000\nScenario 2 of 4: Title → of scenario-2\n/);
  assert.deepEqual(vtt.split('\n').filter((line) => line.includes('Stand-in')),
    ['Step 1 of scenario-2. Stand-in, not the real payment service.']);
  const cues = filmVerb.cuesOf(vtt);
  assert.equal(cues.length, 12);
  cues.forEach((cue, at) => assert.equal(cue.end, at + 1 < cues.length ? cues[at + 1].start : 48000));
  // The picture at the start of each step is that step's: ffmpeg gives one pixel of it.
  const colour = (ms) => [...childProcess.spawnSync(FFMPEG, ['-v', 'error', '-ss',
    String(ms / 1000), '-i', path.join(output, 'demo.mp4'), '-frames:v', '1', '-vf',
    'crop=2:2:40:40,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).stdout];
  for (const one of data.scenarios) {
    const [screen, green, blue] = [one.start_ms, one.steps[0].start_ms, one.steps[1].reached_ms]
      .map(colour);
    assert.ok(Math.max(...screen) < 60, `${screen}`);
    assert.ok(green[1] > 100 && green[2] < 40, `${green}`);
    assert.ok(blue[2] > 200 && blue[1] < 40, `${blue}`);
  }
});

test('film record: the evidence has the times of the files that film steps wrote', { skip: NO_FILM }, async () => {
  // Catches: a form of the step's files that the session cannot read, or reads as other times.
  const { output, result, scripts, ...here } = await parted();
  pushed(here.root, scripts);
  assert.equal(childProcess.spawnSync('git', ['-C', here.dir, '-c', 'user.name=T', '-c',
    'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'one']).status, 0);
  const steps = path.join(tmp, `steps-${++folders}`);
  const step = path.join(steps, 'first', 'film');
  fs.mkdirSync(step, { recursive: true });
  fs.renameSync(output, path.join(step, 'output'));
  fs.writeFileSync(path.join(step, 'result.json'), '{}');
  fs.writeFileSync(path.join(step, 'result'), JSON.stringify(result));
  const deps = { ...here.deps, plugin: composed.runHome(path.join(tmp, `home-${++folders}`),
    { step_results: steps }) };
  assert.deepEqual(scripts.map((one) => call(['film', 'result', one.scenario], deps).status),
    [0, 0, 0, 0]);
  const review = path.join(here.dir, 'review.md');
  const record = (id, ...lines) => {
    fs.writeFileSync(review, `${lines.join('\n')}\n`);
    const done = call(['film', 'record', id, '--review', review, '--media', '1'], deps);
    return done.status === 0 ? JSON.parse(fs.readFileSync(path.join(here.root, `${id}.json`),
      'utf8')) : done;
  };
  const passed = ['Step 1: passed', 'Step 2: passed'];
  const times = (data) => [data.start_ms, ...data.steps.flatMap((one) =>
    one.frames.map((frame) => frame.time_ms))];
  assert.deepEqual(times(record('scenario-1', ...passed)), [0, 4000, 7960, 8010, 11960]);
  assert.deepEqual(times(record('scenario-3', ...passed)), [24000, 28000, 31960, 32010, 35960]);
});

test('film steps: with a scenario that failed there is no film of the work item, and no fault of Qory', { skip: NO_FILM }, async () => {
  // Catches: a film of the work item that shows a failure or lacks a scenario, and the film that
  // was left out read as a fault of Qory, which ends the run in place of the return to Build.
  const { output, result, scripts, ...here } = await parted({ failed: {
    'scenario-2': { step: 0, why: 'no field' }, 'scenario-3': { step: 2, why: 'no text' } } });
  assert.deepEqual(result.scenarios.map((one) => one.status), [0, 1, 1, 0]);
  assert.equal('demo' in result, false);
  assert.deepEqual(result.failed_scenarios, [{ scenario: 'scenario-3',
    title: 'Title --> of scenario-3', cause: 'Step 2: no text.' }]);
  assert.deepEqual(fs.readdirSync(output).sort(), ['scenario-1', 'scenario-4']);
  pushed(here.root, scripts);
  const steps = path.join(tmp, `steps-${++folders}`);
  const step = path.join(steps, 'first', 'film');
  fs.mkdirSync(step, { recursive: true });
  fs.writeFileSync(path.join(step, 'result.json'), '{}');
  fs.writeFileSync(path.join(step, 'result'), JSON.stringify(result));
  const deps = { ...here.deps, plugin: composed.runHome(path.join(tmp, `home-${++folders}`),
    { step_results: steps }) };
  const shown = scripts.map((one) => call(['film', 'result', one.scenario], deps));
  assert.deepEqual(shown.map((one) => one.status), [0, 1, 1, 0]);
  assert.deepEqual(shown.map((one) => (/Kind: (\w+)/.exec(one.out) || [])[1]),
    [undefined, 'setup', undefined, undefined]);
  assert.match(shown[2].out, /\n {2}no text\.\n(.*\n)*Stored no film: it failed in step 2\.\n$/);
});

test('film steps: a film of a work item over the limit is encoded once more, and one that never fits is not stored', { skip: NO_FILM }, async () => {
  const small = await parted({ filmLimit: 1000 });
  assert.equal(small.result.demo.status, 3);
  assert.match(small.result.demo.output, /^End the run: the film of the work item cannot be stored\./);
  assert.ok(!fs.existsSync(path.join(small.output, 'demo.mp4')));
  // The results of the scenarios stay.
  assert.deepEqual(small.result.scenarios.map((one) => one.status), [0, 0, 0, 0]);
  const noisy = await parted({ noise: 60 });
  const size = (one) => fs.statSync(path.join(one.output, 'demo.mp4')).size;
  // The limit is the size of the film without its captions, so the join is just over it.
  const again = await parted({ noise: 60, filmLimit: filmVerb.encodedSize([size(noisy)]) });
  assert.equal(again.result.demo.status, 0, again.result.demo.output);
  assert.ok(size(again) < size(noisy), `${size(again)} and ${size(noisy)} bytes`);
  assert.equal(probe(path.join(again.output, 'demo.mp4')).seconds, 48);
  assert.equal(probe(path.join(again.output, 'demo.mp4')).width, 1280);
});

test('film steps: with no film of a scenario there is no film of the work item', async () => {
  const here = await faked('ok', FAILING_FFMPEG);
  const inputs = path.join(tmp, `inputs-${++folders}`);
  const file = path.join(inputs, 'demo-script', 'scenario-1', 'v1', 'scenario-1.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(scenario('scenario-1', ...ORDERS)));
  const output = path.join(tmp, `output-${++folders}`);
  fs.mkdirSync(output);
  const done = call(['film', 'steps'], { ...here.deps, env: { ...here.deps.env,
    QORY_APP_ADDRESS: 'http://127.0.0.1:9/', QORY_STEP_INPUTS: inputs, QORY_STEP_OUTPUT: output } });
  assert.equal(done.status, 0, done.out + done.err);
  const data = JSON.parse(fs.readFileSync(path.join(here.dir, '.qory', 'film-steps.json'),
    'utf8'));
  assert.equal(data.scenarios.length, 1);
  assert.notEqual(data.scenarios[0].status, 0);
  assert.equal('demo' in data, false);
});

const { screenHtml, screenMs } = require(path.join(SKILL, 'lib/film-screens.cjs'));

test('film screens: a title and an intro are text, and the screen stays 4 to 8 s by its words', () => {
  const html = screenHtml({ place: 2, count: 4, title: '<img src=x onerror=alert(1)> & "it\'s"',
    intro: '</p><script>1</script>' });
  assert.ok(html.includes('Scenario 2 of 4'));
  assert.ok(html.includes('&#60;img src=x onerror=alert(1)&#62; &#38; &#34;it&#39;s&#34;'), html);
  assert.ok(!html.includes('<img') && !html.includes('<script'), html);
  assert.ok(!screenHtml({ place: 1, count: 1, title: 'One' }).includes('<p>'));
  assert.equal(screenMs('Open it'), 4000);
  assert.equal(screenMs('Change a quantity in the cart', 'A customer has two lamps in the cart ' +
    'and changes the number.'), 5500);
  assert.equal(screenMs('word '.repeat(200)), 8000);
});

test('film screens: a long title and two long sentences fit in the window', { skip: NO_BROWSER }, async () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'screens-'));
  const words = 'A customer changes the number of lamps in the cart, and the total changes ';
  const file = path.join(dir, 'long.jpg');
  const done = childProcess.spawnSync(process.execPath, [path.join(SKILL, 'lib/film-screens.cjs')],
    { encoding: 'utf8', input: JSON.stringify({ browser: BROWSER, browserMs: BROWSER_MS,
      screens: [{ file, html: screenHtml({ place: 1, count: 1, title: words.repeat(6),
        intro: `${words.repeat(8)}${'x'.repeat(300)}` }) }] }) });
  assert.equal(done.status, 0, done.stderr);
  // The edges of the picture are the background: no text reaches them.
  const rows = childProcess.spawnSync(FFMPEG || 'ffmpeg', ['-v', 'error', '-i', file, '-f',
    'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 4 * 1024 * 1024 }).stdout;
  if (!FFMPEG) return;
  assert.equal(rows.length, 1280 * 720);
  const light = (from, to) => rows.subarray(from * 1280, to * 1280).some((value) => value > 80);
  assert.ok(!light(0, 20) && !light(700, 720) && light(60, 660));
  assert.ok(!Array.from({ length: 720 }, (_, y) => rows.subarray(y * 1280 + 1150, (y + 1) * 1280))
    .some((row) => row.some((value) => value > 80)));
});

test('browser: the waits of a page are the times in which the app has not answered while the player waits', { skip: NO_BROWSER }, async () => {
  // Catches: a click, a ring or a typed text in a wait, a wait that goes on after the answer, the
  // loading text of a new page in the wait of the page before it, and a text that a wait found in
  // the wait after it, which would cut it from the film.
  await paged((req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    const html = (body) => { res.setHeader('Content-Type', 'text/html'); res.end(body); };
    if (pathname === '/late') setTimeout(() => res.end('answer'), 1200);
    else if (pathname === '/slow.js') setTimeout(() => res.end(''), 1200);
    else if (pathname === '/save') setTimeout(() => res.end('Order saved'), 600);
    else if (pathname === '/order') setTimeout(() => res.end('Order 5 details'), 2500);
    else if (pathname === '/orders') {
      html(`<!doctype html><button id="save">Save</button><p id="out">Orders</p>
        <p id="far" style="margin-top:2000px" hidden>End</p><script>
        const get = (url) => fetch(url).then((one) => one.text());
        const show = (text) => { out.textContent = text; };
        const order = () => get('/order').then(show);
        save.onclick = () => get('/save').then((text) => { show(text); order();
          far.hidden = false; setTimeout(() => show('Wait'), 1500); });
        if (location.search) onload = order;</script>
        ${req.url.includes('?') ? '<script src="/slow.js"></script>' : ''}`);
    } else if (pathname === '/late.js') setTimeout(() => res.end('load.textContent = "ready"'), 1200);
    else if (pathname === '/next') {
      setTimeout(() => html('<p id="load">Loading</p><script src="/late.js"></script>'), 1200);
    } else {
      html(`<!doctype html><button id="ask">Ask</button><input id="name"><a href="/next">Next</a>
        <p id="out"></p><script>ask.onclick = () => fetch('/late').then((one) => one.text())
        .then((text) => { out.textContent = text; setTimeout(() => { out.textContent = 'spun'; },
        1500); });</script>`);
    }
  }, async (page, origin) => {
    page.showMarks('red');
    await page.goto(`${origin}/`);
    const since = Date.now();
    const waits = () => page.waits().filter(([from]) => from >= since);
    await page.type('#name', 'Lamp', 3000);
    assert.deepEqual(waits(), []);
    // The wait ends with the answer, 1.2 s, and not with the text that shows 1.5 s after it.
    await page.click('#ask', 3000);
    const clicked = Date.now();
    await page.waitText('spun', 3000);
    const [[from, to], ...none] = waits();
    assert.deepEqual(none, []);
    assert.ok(from >= clicked - 20 && to - from > 900 && to - from < 1500, `${to - from} ms`);
    // The page before the next one, and the loading text of the next one, are two waits.
    await page.click('text=Next', 3000);
    await page.waitText('ready', 3000);
    const next = waits().slice(1).filter(([one, other]) => other - one > 500);
    assert.equal(next.length, 2, JSON.stringify(waits().map(([a, b]) => [a - since, b - since])));
    assert.ok(next[1][0] - next[0][1] < 50);
    // What an open, a wait or a scroll found stays: the wait after it is another one, which
    // starts there and keeps its own first second.
    const found = async (find) => {
      await find();
      const at = Date.now();
      await page.waitText('Order 5 details', 5000);
      const [after] = page.waits().filter(([, to]) => to > at + 100);
      assert.ok(Math.abs(after[0] - at) < 150, `${after[0] - at} ms after ${find}`);
    };
    const scroll = () => page.locate('#far', 3000, false, false, true);
    await found(() => page.goto(`${origin}/orders?open`));
    await page.goto(`${origin}/orders`);
    await page.click('#save', 3000);
    await found(() => page.waitText('Order saved', 3000));
    await page.goto(`${origin}/orders`);
    await page.click('#save', 3000);
    await found(scroll);
  });
});

test('film: the picture of a wait is blank only with one colour, on a dark page too', { skip: NO_FILM }, async () => {
  // Catches: a wait on a plain page with a spinner or a line of text that goes whole, and a blank
  // page that stays. The runner gives a film whose first picture stays for a wait of 5 s.
  const dir = fs.mkdtempSync(path.join(tmp, 'blank-'));
  const bodies = { dark: '<body style="background:#14161a">', white: '<body>',
    text: '<body>Loading', spinner: '<body style="background:#14161a"><div style="width:24px;' +
      'height:24px;border:2px solid #333;border-radius:50%">' };
  const drawn = childProcess.spawnSync(process.execPath, [path.join(SKILL, 'lib/film-screens.cjs')],
    { encoding: 'utf8', input: JSON.stringify({ browser: BROWSER, browserMs: BROWSER_MS,
      screens: Object.entries(bodies).map(([name, body]) => ({ file: path.join(dir, `${name}.jpg`),
        html: `<!doctype html>${body}<i class="m"></i>` })) }) });
  assert.equal(drawn.status, 0, drawn.stderr);
  const lengths = {};
  for (const name of Object.keys(bodies)) {
    const runner = path.join(dir, `${name}.cjs`);
    fs.writeFileSync(runner, `const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
let result = { app: { started: false, ran: false, why: null }, signIns: [], part: 'the browser' };
if (spec.serve) {
  const { dir } = spec.runs[0].capture;
  fs.copyFileSync('${dir}/${name}.jpg', dir + '/f000001.jpg');
  fs.copyFileSync('${dir}/text.jpg', dir + '/f000002.jpg');
  result = { app: { started: true, ran: true, why: null }, signIns: [], unfinished: null,
    runs: [{ ok: true, step: null, why: null, outside: null, capture: { kind: 'film',
      frames: [{ file: 'f000001.jpg', at: 0 }, { file: 'f000002.jpg', at: 5000 }], starts: [0],
      waits: [{ from: 0, to: 5000 }], end: 6000 } }] };
}
fs.writeFileSync(spec.resultFile, JSON.stringify(result), { flag: 'wx' });
`);
    const here = await filming([scenario('scenario-1', ...ORDERS)]);
    const done = call(['film', 'scenario-1', '--artifacts', here.plan], { ...here.deps,
      preflight: { ...here.deps.preflight, runner } });
    assert.equal(done.status, 0, done.out + done.err);
    lengths[name] = probe(path.join(here.root, '.film', 'scenario-1', 'scenario-1.mp4')).seconds;
  }
  assert.deepEqual(lengths, { dark: 3, white: 3, text: 4, spinner: 4 });
});

test('film: the command of the step film holds the highlight in quotes, and reads back only that form', () => {
  // Catches: a highlight that breaks out of the quotes of /bin/sh, a stored command of another
  // form that a check of the lock takes, and --highlight on a call other than film steps.
  const bare = filmVerb.FILM_STEP.command;
  assert.equal(filmVerb.stepCommand(undefined), bare);
  assert.equal(filmVerb.stepCommand("red'; rm -rf ~; '"), bare);
  const command = filmVerb.stepCommand('oklch(55% 0.2 250)');
  assert.equal(command, `${bare} --highlight 'oklch(55% 0.2 250)'`);
  const argv = childProcess.execFileSync('/bin/sh', ['-c', command.replace(/^node \S+/,
    'printf "%s|"')], { encoding: 'utf8' });
  assert.equal(argv, 'film|steps|--highlight|oklch(55% 0.2 250)|');
  assert.equal(filmVerb.commandHighlight(command), 'oklch(55% 0.2 250)');
  for (const other of [bare, `${bare} --highlight 'red'; true '`, `${bare} --highlight ''`,
    `${bare} --highlight 'red' `, `${bare} --highlight red`, 7, undefined]) {
    assert.equal(filmVerb.commandHighlight(other), null, JSON.stringify(other));
  }
  for (const argv of [['todo'], ['scenario-1'], ['frames', 'scenario-1']]) {
    const done = call(['film', ...argv, '--highlight', 'red']);
    assert.equal(done.status, 2, done.out + done.err);
    assert.match(done.out + done.err, /Give film a scenario id/, argv.join(' '));
  }
});

test('film pages: a picture of each page at each width, after the sign-in of the first script', { skip: NO_BROWSER }, async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const done = call(['film', 'pages', '/orders', '/clock', '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  assert.equal(done.out.split('\n')[0], 'Took 6 pictures of 2 pages in .film/pages/ at 360, ' +
    '768, 1280 px.');
  const names = fs.readdirSync(path.join(here.root, '.film', 'pages')).sort();
  assert.deepEqual(names, ['page-clock-1280.png', 'page-clock-360.png', 'page-clock-768.png',
    'page-orders-1280.png', 'page-orders-360.png', 'page-orders-768.png', 'pages.json']);
  // The width of a PNG is at bytes 16 to 19 of its header.
  const width = (name) => fs.readFileSync(path.join(here.root, '.film', 'pages', name))
    .readUInt32BE(16);
  assert.deepEqual(['page-orders-360.png', 'page-orders-768.png', 'page-orders-1280.png'].map(width),
    [360, 768, 1280]);
});

test('film pages: a picture shows the text below the window, and a page with an error status gets none', { skip: NO_BROWSER }, async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const done = call(['film', 'pages', '/gone', '/long-Old', '/long-New', '--artifacts',
    here.plan], here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  assert.deepEqual(done.out.trim().split('\n').slice(0, 2), [
    'Check "/gone" against the app: it answered 404.',
    'Took 6 pictures of 2 pages in .film/pages/ at 360, 768, 1280 px.']);
  const folder = path.join(here.root, '.film', 'pages');
  assert.equal(fs.readdirSync(folder).length, 7);
  for (const width of [360, 768, 1280]) {
    const [old, next] = ['old', 'new'].map((page) =>
      fs.readFileSync(path.join(folder, `page-long-${page}-${width}.png`)));
    // The width and the height of a PNG are at bytes 16 to 23 of its header.
    assert.equal(old.readUInt32BE(16), width);
    assert.ok(old.readUInt32BE(20) > 3000);
    // The two pages differ only in the word 3000 px down.
    assert.notDeepEqual(old, next);
  }
  const gone = () => call(['film', 'pages', '/gone', '--artifacts', here.plan], here.deps);
  // The pictures of an earlier call stay, as the calls take the pages that are due in turn.
  const later = gone();
  assert.equal(later.status, 0, later.out + later.err);
  assert.equal(later.out, 'Check "/gone" against the app: it answered 404.\n');
  assert.equal(fs.readdirSync(folder).length, 7);
  fs.rmSync(folder, { recursive: true });
  const none = gone();
  assert.equal(none.status, 1, none.out + none.err);
  assert.deepEqual(none.out.trim().split('\n'), [
    'Check "/gone" against the app: it answered 404.', 'Took no pictures of pages.']);
});

// The y of a line through each image of a page /images-<kind> of APP.
const IMAGE_LINES = [1400, 2900, 4400];

// pixels returns the height of the PNG file of 8 bits a channel, and at(x, y), its colour there
// as six hexadecimal digits.
function pixels(file) {
  const png = fs.readFileSync(file);
  const data = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') {
      data.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
    }
  }
  const [width, height, size] = [png.readUInt32BE(16), png.readUInt32BE(20), png[25] === 6 ? 4 : 3];
  const raw = zlib.inflateSync(Buffer.concat(data));
  const row = width * size;
  const out = Buffer.alloc(row * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < row; x += 1) {
      const left = x >= size ? out[y * row + x - size] : 0;
      const up = y ? out[(y - 1) * row + x] : 0;
      const corner = x >= size && y ? out[(y - 1) * row + x - size] : 0;
      const [a, b, c] = [up - corner, left - corner, left + up - 2 * corner].map(Math.abs);
      const paeth = a <= b && a <= c ? left : b <= c ? up : corner;
      out[y * row + x] = raw[y * (row + 1) + 1 + x] +
        [0, left, up, (left + up) >> 1, paeth][raw[y * (row + 1)]];
    }
  }
  return { height, at: (x, y) => out.toString('hex', y * row + x * size, y * row + x * size + 3) };
}

// shownAt returns, for the picture of the page /images-<name> at width, the colours of its three
// images and of its header, and its height.
function shownAt(here, name, width) {
  const { height, at } = pixels(path.join(here.root, '.film', 'pages',
    `page-images-${name}-${width}.png`));
  return { images: IMAGE_LINES.map((y) => at(150, y)), header: at(150, 20), height };
}

test('browser: a picture of a whole page that fits the window changes no width of the page', { skip: NO_BROWSER }, async () => {
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!doctype html><p>Orders</p><script>const seen = [];' +
      'addEventListener("resize", () => seen.push(innerWidth));</script>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = new Browser(BROWSER, { origin });
  try {
    await browser.start(BROWSER_MS);
    const page = await browser.page({ origin });
    await page.goto(`${origin}/`);
    // The page gets a resize event in the next frame.
    const frames = 'new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => ' +
      'done(seen.splice(0)))))';
    for (const width of [360, 768, 1280]) {
      await page.resize(width);
      await page.evaluate(frames);
      const png = await page.screenshot('png', { whole: true });
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [width, 720]);
      assert.deepEqual(await page.evaluate(frames), []);
    }
  } finally {
    await browser.stop();
    server.close();
  }
});

test('film pages: a picture shows the images far down the page, which load late or slowly', { skip: NO_BROWSER }, async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const done = call(['film', 'pages', '/images-lazy', '/images-script', '/images-slow',
    '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  for (const name of ['lazy', 'script', 'slow']) {
    for (const width of [360, 768, 1280]) {
      // The header, which left the window during the scroll, is back at the top.
      assert.deepEqual(shownAt(here, name, width), { images: ['ff0000', 'ff0000', 'ff0000'],
        header: '0000ff', height: 5800 }, `${name} at ${width} px`);
    }
  }
});

test('film pages: a picture shows each image of a page that images with no size make longer', { skip: NO_BROWSER }, async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const done = call(['film', 'pages', '/images-bare', '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  for (const width of [360, 768, 1280]) {
    const { at } = pixels(path.join(here.root, '.film', 'pages', `page-images-bare-${width}.png`));
    assert.deepEqual(Array.from({ length: 11 }, (_, n) => at(150, 1000 + 1400 * n)),
      Array(11).fill('ff0000'), `${width} px`);
  }
});

test('film pages: a page that is busy for over 1 s as it scrolls still shows its images and header', { skip: NO_BROWSER }, async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const done = call(['film', 'pages', '/images-busy', '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  for (const width of [360, 768, 1280]) {
    assert.deepEqual(shownAt(here, 'busy', width), { images: ['ff0000', 'ff0000', 'ff0000'],
      header: '0000ff', height: 5800 }, `${width} px`);
  }
});

test('film pages: an image that never answers and a page that grows as it scrolls hold up no picture', { skip: NO_BROWSER }, async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const never = call(['film', 'pages', '/images-never', '--artifacts', here.plan],
    { ...here.deps, preflight: { ...here.deps.preflight, imagesMs: 9000 } });
  assert.equal(never.status, 0, never.out + never.err);
  for (const width of [360, 768, 1280]) {
    assert.deepEqual(shownAt(here, 'never', width), { images: ['ff0000', 'ffffff', 'ff0000'],
      header: '0000ff', height: 5800 });
  }
  const grow = call(['film', 'pages', '/images-grow', '--artifacts', here.plan], here.deps);
  assert.equal(grow.status, 0, grow.out + grow.err);
  for (const width of [360, 768, 1280]) {
    const { images, height } = shownAt(here, 'grow', width);
    assert.deepEqual(images, ['ff0000', 'ff0000', 'ff0000']);
    // The scroll stops at 4 times the first height, 23,200 px, and a scroll there adds the last
    // part: no width goes further.
    assert.ok(height > 23200 && height < 27000, `${width} px: ${height}`);
  }
});

test('film pages: a page whose first answer takes 12 s gets its picture', { skip: NO_BROWSER }, async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const done = call(['film', 'pages', '/slow', '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  assert.match(done.out, /^Took 3 pictures of 1 page in \.film\/pages\/ /);
});

test('film pages: a page that does not open, or stops answering, is alone without a picture, and one past the limit is still due', { skip: NO_BROWSER }, async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const pages = (more, ...paths) => call(['film', 'pages', ...paths, '--artifacts', here.plan],
    { ...here.deps, preflight: { ...here.deps.preflight, ...more } });
  const other = await freePort();
  Object.assign(here.deps.env, { OTHER_PORT: String(other),
    OTHER_LOG: path.join(tmp, `other-${++folders}.log`) });
  // lines returns what a call with exit 0 printed, without the lines "Push:".
  const lines = (got) => {
    assert.equal(got.status, 0, got.out + got.err);
    return got.out.trim().split('\n').filter((line) => !line.startsWith('Push: '));
  };
  const took = (number) => `Took ${3 * number} pictures of ${number} page${number > 1 ? 's' : ''} ` +
    'in .film/pages/ at 360, 768, 1280 px.';
  const away = `the page opened http://127.0.0.1:${other}, outside the app`;
  const pictured = () => [...new Set(fs.readdirSync(path.join(here.root, '.film', 'pages'))
    .filter((name) => name.endsWith('.png')).map((name) => name.replace(/-[0-9]+\.png$/, '')))];
  const alone = pages({ openMs: 2000 }, '/never');
  assert.equal(alone.status, 1, alone.out + alone.err);
  assert.deepEqual(alone.out.trim().split('\n'), ['Check "/never" against the app: the page ' +
    'did not answer within 2 s.', 'Took no pictures of pages.']);
  // Each call ends at the page that did not open, and the next one has the pages after it.
  assert.deepEqual(lines(pages({ openMs: 2000 }, '/orders', '/never', '/away', '/clock')),
    ['No picture of /never: the page did not answer within 2 s.', took(1),
      "Still due: '/away' '/clock'"]);
  assert.deepEqual(lines(pages({}, '/away', '/clock')), [`No picture of /away: ${away}.`,
    "Still due: '/clock'"]);
  // A script that leaves the app a moment after the load, and a frame of another origin, which
  // leaves the page as it is.
  assert.deepEqual(lines(pages({}, '/script-away', '/framed', '/clock')),
    [`No picture of /script-away: ${away}.`, "Still due: '/framed' '/clock'"]);
  assert.deepEqual(lines(pages({}, '/framed', '/clock')), [took(1), "Still due: '/clock'"]);
  assert.deepEqual(lines(pages({}, '/clock')), [took(1)]);
  assert.deepEqual(pictured().sort(), ['page-clock', 'page-framed', 'page-orders']);
  // The page stops after its first picture, which goes with it.
  assert.deepEqual(lines(pages({ imagesMs: 9000 }, '/settings', '/stuck', '/clock')),
    ['No picture of /stuck: the page stopped answering.', took(1), "Still due: '/clock'"]);
  assert.deepEqual(pictured().sort(), ['page-clock', 'page-framed', 'page-orders',
    'page-settings']);
  const next = pages({ maxMs: 40000 }, '/orders', '/never');
  assert.equal(next.status, 0, next.out + next.err);
  assert.equal(next.out.trim().split('\n').at(-1), "Still due: '/never'");
  const late = pages({ maxMs: 8000 }, '/never');
  assert.equal(late.status, 3, late.out + late.err);
  assert.deepEqual(late.out.split('\n').slice(0, 2), ['Open fewer pages, then run film pages ' +
    'again.', '  The pictures ran past their limit of 8 s.']);
});

// pageFile writes the file of the page called name, with the address and the setup, and barAt
// returns the colour of the bar of the page's picture at each width.
const pageFile = (here, name, address, setup) => {
  const folder = path.join(here.root, '.demo', 'pages');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, `${name}.json`), JSON.stringify({ address, setup }));
};
const barAt = (here, name) => [360, 768, 1280].map((width) => pixels(path.join(here.root, '.film',
  'pages', `page-${name}-${width}.png`)).at(150, 20));
const [BLUE, GREEN, RED] = ['0000ff', '00ff00', 'ff0000'];

test('film pages: a file opens a page after its actions, in a new page of the browser, and one ' +
  'whose action fails holds up no other', { skip: NO_BROWSER }, async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const add = [{ do: 'click', target: '#add' }, { do: 'wait', text: 'In the cart: 1' }];
  pageFile(here, 'The cart with two products', '/cart', [...add, { do: 'click', target: '#add' },
    { do: 'wait', text: 'In the cart: 2' }]);
  pageFile(here, 'The cart with a gift', '/cart', [...add, { do: 'click', target: '#gift' }]);
  pageFile(here, 'The cart with one product', '/cart', add);
  pageFile(here, 'A page that is gone', '/gone', []);
  // The names come first: the paths are opened before the files.
  const done = call(['film', 'pages', 'The cart with two products', 'The cart with a gift',
    'A page that is gone', 'The cart with one product', '/cart', '--artifacts', here.plan],
  here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  const lines = done.out.trim().split('\n');
  assert.match(lines[0], /^No picture of The cart with a gift: action 3 \(click #gift\) failed: .+[^.]\.$/);
  assert.deepEqual(lines.slice(1, 3), ['No picture of A page that is gone: it answered 404.',
    'Took 9 pictures of 3 pages in .film/pages/ at 360, 768, 1280 px.']);
  assert.equal(lines.length, 6);
  assert.match(lines[4], /^Push: artifact push screenshot --name page-the-cart-with-two-products --note 'The cart with two products' /);
  assert.deepEqual(barAt(here, 'cart'), [BLUE, BLUE, BLUE]);
  assert.deepEqual(barAt(here, 'the-cart-with-two-products'), [RED, RED, RED]);
  assert.deepEqual(barAt(here, 'the-cart-with-one-product'), [GREEN, GREEN, GREEN]);
});

test('film pages: the reason of each page with no picture is in the list for the build report', { skip: NO_BROWSER }, async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  Object.assign(here.deps.env, { OTHER_PORT: String(await freePort()),
    OTHER_LOG: path.join(tmp, `other-${++folders}.log`) });
  pageFile(here, 'A gift', '/cart', [{ do: 'click', target: '#gift' }]);
  pageFile(here, 'A text', '/cart', [{ do: 'wait', text: 'Gift' }]);
  const pages = ['/gone', '/away', '/never', 'A gift', 'A text', 'No file'];
  const folder = path.join(here.root, '.film', 'pages');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'pages.json'), JSON.stringify({ pages: pages.map((one, at) =>
    ({ path: one, name: `page-${at}` })) }));
  const film = (...names) => call(['film', 'pages', ...names, '--artifacts', here.plan],
    { ...here.deps, preflight: { ...here.deps.preflight, openMs: 2000 } });
  assert.equal(film(...pages.filter((one) => one !== '/never')).status, 0);
  film('/never');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, 'pages.json'), 'utf8')).pages
    .map((one) => one.why), ['the page showed an error (404)', 'the page left the app',
    'the page did not load', 'a click on the way there failed', 'a step on the way there failed',
    'a step on the way there failed']);
});

test('film pages: a sign-in that fails is the reason of each page of the call', { skip: NO_BROWSER }, async () => {
  const here = await filming([{ ...scenario('scenario-1', ...ORDERS),
    setup: [{ do: 'open', url: '/orders' }, { do: 'click', target: '#no-sign-in' }] }]);
  pageFile(here, 'The cart', '/cart', []);
  const folder = path.join(here.root, '.film', 'pages');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'pages.json'), JSON.stringify({ pages: ['/orders', 'The cart',
    '/later'].map((one, at) => ({ path: one, name: `page-${at}` })) }));
  const done = call(['film', 'pages', '/orders', 'The cart', '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 1, done.out + done.err);
  assert.match(done.out, /failed in the sign-in\./);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, 'pages.json'), 'utf8')).pages
    .map((one) => one.why), ['a step on the way there failed', 'a step on the way there failed',
    undefined]);
});

test('film pages: the first picture is at the width that the actions of a file left', { skip: NO_BROWSER }, async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const open = { do: 'click', target: '#open' };
  pageFile(here, 'The menu on a phone', '/panel-phone-600', [{ do: 'resize', width: 390 }, open]);
  pageFile(here, 'The panel at the side', '/panel-side-1000', [open]);
  const done = call(['film', 'pages', 'The menu on a phone', 'The panel at the side',
    '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 0, done.out + done.err);
  assert.deepEqual(barAt(here, 'the-menu-on-a-phone'), [RED, BLUE, BLUE]);
  assert.deepEqual(barAt(here, 'the-panel-at-the-side'), [BLUE, BLUE, RED]);
});

test('film pages: a file that the time of the call has no room for is still due', { skip: NO_BROWSER }, async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  pageFile(here, 'The cart', '/cart', []);
  pageFile(here, 'The cart with a wait', '/cart', [{ do: 'wait', text: 'In the cart',
    timeout_ms: 60000 }]);
  const film = (...names) => call(['film', 'pages', ...names, '--artifacts', here.plan],
    { ...here.deps, preflight: { ...here.deps.preflight, openMs: 2000, maxMs: 80000 } });
  const first = film('/orders', 'The cart with a wait', 'The cart');
  assert.equal(first.status, 0, first.out + first.err);
  assert.match(first.out, /^Took 6 pictures of 2 pages /);
  assert.equal(first.out.trim().split('\n').at(-1), "Still due: 'The cart with a wait'");
  assert.match(film('The cart with a wait').out, /^Took 3 pictures of 1 page /);
});

test('film pages: a file with a mistake gets no run, and a line with the mistake', async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const env = { ...here.deps.env, QORY_OUTBOX: '' };
  const whyOf = (name) => {
    const done = call(['film', 'pages', name, '--artifacts', here.plan], { ...here.deps, env,
      preflight: { ...here.deps.preflight, browsers: [] } });
    assert.equal(done.status, 0, done.out + done.err);
    const [line, ...more] = done.out.trim().split('\n');
    assert.deepEqual(more, []);
    const start = `No picture of ${name}: `;
    assert.ok(line.startsWith(start), line);
    return line.slice(start.length);
  };
  assert.equal(whyOf('The cart'), '.demo/pages/The cart.json cannot be read.');
  const form = '.demo/pages/The cart.json needs address, a path that starts with /, and setup, ' +
    'and no other key.';
  pageFile(here, 'The cart', 'cart', []);
  assert.equal(whyOf('The cart'), form);
  fs.writeFileSync(path.join(here.root, '.demo', 'pages', 'The cart.json'), '{"address": "/cart"}');
  assert.equal(whyOf('The cart'), form);
  fs.writeFileSync(path.join(here.root, '.demo', 'pages', 'The cart.json'), '{');
  assert.equal(whyOf('The cart'), '.demo/pages/The cart.json is no valid JSON.');
  pageFile(here, 'The cart', '//example.com/cart', []);
  assert.match(whyOf('The cart'), /^the address of \.demo\/pages\/The cart\.json is not under http:/);
  pageFile(here, 'The cart', '/cart', [{ do: 'hover', target: '#add' }]);
  assert.match(whyOf('The cart'), /The cart\.json/);
  pageFile(here, 'The cart', '/cart', [{ do: 'type', target: '#add', variable: 'ANTHROPIC_API_KEY' }]);
  assert.match(whyOf('The cart'), /types ANTHROPIC_API_KEY, which is a secret of this run\.$/);
  // Another word than a path or a plain name is refused, as before.
  const other = call(['film', 'pages', 'https://example.com', '--artifacts', here.plan], here.deps);
  assert.equal(other.status, 1, other.out + other.err);
});

test('film pages: a path outside the App address is refused before any run', async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const plan = pinnedPlan(['App address: `http://127.0.0.1:41111/app`'], 'node app/server.cjs');
  const done = call(['film', 'pages', '/app/x', '/admin', '--artifacts', plan], here.deps);
  assert.equal(done.status, 1, done.out + done.err);
  assert.equal(done.out.split('\n')[0],
    'Open only pages under http://127.0.0.1:41111/app, as paths that start with /.');
  assert.equal(fs.existsSync(path.join(here.root, '.film')), false);
  // A path that starts with // names a host, so it is another origin and is refused too.
  const host = call(['film', 'pages', '//example.com/app/x', '--artifacts', plan], here.deps);
  assert.equal(host.status, 1, host.out + host.err);
});

test('film: a link in place of .film is refused before the browser starts', async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const outside = fs.mkdtempSync(path.join(tmp, 'outside-'));
  fs.symlinkSync(outside, path.join(here.root, '.film'));
  // The refusal comes before ffmpeg runs, so any program stands in where none is installed.
  const deps = { ...here.deps,
    preflight: { ...here.deps.preflight, ffmpegs: [process.execPath] } };
  const done = call(['film', 'scenario-1', '--artifacts', here.plan], deps);
  assert.equal(done.status, 3, done.out + done.err);
  assert.equal(done.out.split('\n')[0], 'Make the artifact folder writable, and remove .film if ' +
    'it is a link.');
  assert.deepEqual(fs.readdirSync(outside), []);
});

test('film: a film scenario with no ffmpeg exits 3 with the fix, a missing script exits 3, bad arguments exit 2', async () => {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const deps = { ...here.deps,
    preflight: { ...here.deps.preflight, ffmpegs: [path.join(tmp, 'x')] } };
  const none = call(['film', 'scenario-1', '--artifacts', here.plan], deps);
  assert.equal(none.status, 3, none.out + none.err);
  assert.equal(none.out.split('\n')[0], 'Add ffmpeg to the dev container, then run film ' +
    'again.');
  const absent = call(['film', 'scenario-2', '--artifacts', here.plan], here.deps);
  assert.equal(absent.status, 3, absent.out + absent.err);
  assert.equal(absent.out.split('\n')[0],
    'Push the demo script of scenario-2, then run film scenario-2 again.');
  for (const argv of [['film'], ['film', 'scenario-1', 'scenario-2'], ['film', 'one'],
    ['film', 'pages']]) {
    assert.equal(call(argv, here.deps).status, 2, argv.join(' '));
  }
});

test('film: the runner, its stop and the ffmpeg limit of a late run end within 585 s', () => {
  const budget = require(path.join(SKILL, 'lib/budget.cjs'));
  assert.equal(budget.CALL_MS, budget.TOOL_CALL_MS - budget.MARGIN_MS);
  assert.equal(preflight.RUN_BUDGET_MS, budget.RUN_BUDGET_MS);
  // A runner that takes all of its budget, and 15 s more to stop: ffmpeg gets what is left of
  // the call, and the three end within CALL_MS.
  const spent = budget.RUN_BUDGET_MS + preflight.STOP_MS;
  assert.ok(spent + filmVerb.ffmpegLimitMs(spent) <= budget.CALL_MS);
  // ffmpeg gets its 90 s after a quick run, and 5 s at the least after a late one.
  assert.equal(filmVerb.ffmpegLimitMs(0), filmVerb.FFMPEG_MS);
  assert.equal(filmVerb.ffmpegLimitMs(540000), 45000);
  assert.equal(filmVerb.ffmpegLimitMs(700000), 5000);
});

test('film: the longest script that demo check accepts is not stopped by the runner, and one second more is refused', () => {
  const budget = require(path.join(SKILL, 'lib/budget.cjs'));
  const demoScript = require(path.join(SKILL, 'lib/demo-script.cjs'))({ ...LIBRARY,
    stepRows: () => [] });
  const waits = (...list) => scenario('scenario-1', ...list.map((ms) => [
    { do: 'wait', text: 'Done', timeout_ms: ms }]));
  const shortened = (data) => demoScript.scriptFindings({ title: data.title, lines: [] }, data,
    'scenario-1.json').filter((one) => one.startsWith('Shorten the waits'));
  // The share, 415 s, in 7 steps: 6 waits of 60 s, one of 48 s, and 1 s at the end of each step.
  const longest = waits(60000, 60000, 60000, 60000, 60000, 60000, 48000);
  assert.deepEqual(shortened(longest), []);
  assert.equal(shortened(waits(60000, 60000, 60000, 60000, 60000, 60000, 49000)).length, 1);
  const loaded = LIBRARY.schema.load(path.join(SKILL, 'schemas'), 'demo-script');
  assert.deepEqual(LIBRARY.schema.errors(loaded, longest, 'scenario-1.json'), []);
  assert.ok(budget.RUN_BUDGET_MS >= budget.START_MS + budget.WAITS_MS);
});

test('film pages: three pages that open as late as a page may still fit in a tool call of 600 s', () => {
  const budget = require(path.join(SKILL, 'lib/budget.cjs'));
  // The start and three opens take 480 s, the images of the 9 pictures 54 s and up to 2 s more
  // for each picture, and 18 s are left to take the pictures.
  assert.equal(OPEN_MS, 120000);
  const most = preflight.maxMs(cappedEnv());
  assert.equal(most - budget.START_MS - 3 * OPEN_MS - budget.IMAGES_MS - 9 * 2000,
    18000);
  assert.ok(most + budget.STOP_MS <= budget.CALL_MS && budget.CALL_MS < 600000);
});

test('film: the encode takes the arguments of ffmpeg that make 25 frames a second', () => {
  assert.ok(filmVerb.ffmpegArguments('scenario-1', '1.000').join(' ')
    .includes('-i frames.txt -vf pad=1280:720:(ow-iw)/2:eval=frame,fps=25,' +
      'tpad=stop_mode=clone:stop_duration=1.000'));
});

test('film: a frame of a narrow window keeps its shape and its time in the film', { skip: !(FFMPEG && FFPROBE) && 'no ffmpeg and ffprobe' }, () => {
  // Catches: a narrow frame stretched to the film, and a filter graph that starts again when the
  // size changes, which moves the times.
  const dir = fs.mkdtempSync(path.join(tmp, 'widths-'));
  const lines = [];
  for (const [at, width] of [1280, 390, 1280].entries()) {
    assert.equal(childProcess.spawnSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i',
      `color=white:s=${width}x720`, '-frames:v', '1', path.join(dir, `f${at}.jpg`)]).status, 0);
    lines.push(`file 'f${at}.jpg'`, `duration ${at === 2 ? 0 : 0.4}`);
  }
  fs.writeFileSync(path.join(dir, 'frames.txt'), `${[...lines, "file 'f2.jpg'"].join('\n')}\n`);
  const made = childProcess.spawnSync(FFMPEG, filmVerb.ffmpegArguments('scenario-1', '0.960'),
    { cwd: dir, encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  // One grey value for each px of a row in the middle, for each frame of the film.
  const rows = childProcess.spawnSync(FFMPEG, ['-v', 'error', '-i', 'scenario-1.mp4.tmp', '-vf',
    'crop=iw:2:0:ih/2,scale=iw:1,format=gray', '-f', 'rawvideo', '-'], { cwd: dir }).stdout;
  const white = Array.from({ length: rows.length / 1280 }, (_, at) => rows
    .subarray(at * 1280, (at + 1) * 1280).filter((value) => value > 128).length);
  assert.equal(white.length, 45, `${white}`);
  white.forEach((count, at) => assert.ok(Math.abs(count - (at >= 10 && at < 20 ? 390 : 1280)) <= 4,
    `frame ${at} has ${count} px of the page`));
  const middle = rows.subarray(15 * 1280, 16 * 1280);
  assert.ok(Math.abs(middle.findIndex((value) => value > 128) - (1280 - 390) / 2) <= 4);
});

test('film: the encode of a film of 480 s at 56 frames a second ends within the time of the call', { skip: !(FFMPEG && FFPROBE && process.env.FILM_ENCODE_TIMING) && 'set FILM_ENCODE_TIMING=1 to run this encode, which takes about 25 s' }, () => {
  const budget = require(path.join(SKILL, 'lib/budget.cjs'));
  const dir = fs.mkdtempSync(path.join(tmp, 'encode-'));
  // 56 distinct frames, each linked 480 times: 26,880 frames, one every 1/56 s.
  assert.equal(childProcess.spawnSync(FFMPEG, ['-v', 'error', '-f', 'lavfi', '-i',
    'testsrc2=size=1280x720:rate=25', '-frames:v', '56', '-q:v', '4', path.join(dir, 's%02d.jpg')])
    .status, 0);
  const lines = [];
  const count = 480 * 56;
  for (let at = 0; at < count; at += 1) {
    const name = `f${String(at + 1).padStart(6, '0')}.jpg`;
    fs.linkSync(path.join(dir, `s${String((at % 56) + 1).padStart(2, '0')}.jpg`),
      path.join(dir, name));
    lines.push(`file '${name}'`, `duration ${(1 / 56).toFixed(3)}`);
  }
  lines.push(`file 'f${String(count).padStart(6, '0')}.jpg'`);
  fs.writeFileSync(path.join(dir, 'frames.txt'), `${lines.join('\n')}\n`);
  const before = Date.now();
  const made = childProcess.spawnSync(FFMPEG, filmVerb.ffmpegArguments('scenario-1', '1.000'),
    { cwd: dir, timeout: filmVerb.FFMPEG_MS, killSignal: 'SIGKILL', encoding: 'utf8' });
  const took = Date.now() - before;
  assert.equal(made.status, 0, made.stderr);
  assert.ok(took < budget.ENCODE_MS, `${took} ms for ${count} frames`);
  assert.ok(probe(path.join(dir, 'scenario-1.mp4.tmp')).seconds > 479);
});

// A runner for the film tests that starts no browser: FILM_FAKE says what it returns. 'late'
// is a run past its limit, 'bad' a frame with a name that the runner never gives, and 'ok' two
// frames written to the folder of the capture.
const FAKE_RUNNER = path.join(tmp, 'film-runner.cjs');
fs.writeFileSync(FAKE_RUNNER, `const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
// With no serve, the film looks only for the browser, which the fake has.
if (!spec.serve) {
  fs.writeFileSync(spec.resultFile, JSON.stringify({ app: { started: false, ran: false,
    why: null }, signIns: [], part: 'the browser' }));
  process.exit(0);
}
const mode = process.env.FILM_FAKE;
const dir = spec.runs[0].capture.dir;
if (process.env.FILM_SPEC) {
  fs.writeFileSync(process.env.FILM_SPEC, JSON.stringify(spec.runs[0].capture));
}
let capture = null;
if (mode !== 'late' && mode !== 'loading' && mode !== 'start' && mode !== 'signin') {
  const files = mode === 'bad' ? ['../outside.jpg'] : ['f000001.jpg', 'f000002.jpg'];
  for (const file of files) if (mode !== 'bad') fs.writeFileSync(dir + '/' + file, 'x');
  capture = { kind: 'film', frames: files.map((file, at) => ({ file, at: at * 40 })),
    starts: [0], end: 1040 };
}
const run = mode === 'late' || mode === 'loading' ? null : mode === 'start' ? { ok: false, step: 0, outside: null,
  why: 'the browser failed: the time for the start ran out before the browser started',
  browser: true, late: true } : mode === 'signin' ? { ok: false, step: 0, outside: null,
  why: 'action 2 (wait for Done) failed: the page showed no such text within 1 s', late: true } : { ok: true, step: null, why: null, outside: null, capture };
const result = { app: { started: true, ran: true, why: null }, signIns: [],
  runs: run ? [run] : [], unfinished: run ? null :
    'the script runs ran past the limit of 535 s', loadingMs: mode === 'loading' ? 400000 : 0 };
fs.writeFileSync(spec.resultFile, JSON.stringify(result) + '\\n', { flag: 'wx' });
`);
const FAKE_FFMPEG = path.join(tmp, 'fake-ffmpeg');
fs.writeFileSync(FAKE_FFMPEG, '#!/bin/sh\n: > scenario-1.mp4.tmp\n', { mode: 0o755 });
const FAILING_FFMPEG = path.join(tmp, 'failing-ffmpeg');
fs.writeFileSync(FAILING_FFMPEG, '#!/bin/sh\necho boom >&2\nexit 1\n', { mode: 0o755 });

// faked returns the checkout of a scenario that films with the fake runner and ffmpeg, and the
// dependencies of call with FILM_FAKE in the environment and ffmpeg as the ffmpeg.
async function faked(fake, ffmpeg, browsers = [process.execPath]) {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const deps = { ...here.deps, env: { ...here.deps.env, FILM_FAKE: fake },
    preflight: { ...here.deps.preflight, browsers, runner: FAKE_RUNNER,
      ffmpegs: [ffmpeg] } };
  return { ...here, deps, film: path.join(here.root, '.film') };
}

test('film: a runner past its limit, a bad frame and a failing ffmpeg remove the new folder', async () => {
  for (const [fake, ffmpeg, line] of [
    ['late', FAKE_FFMPEG, /^Shorten the waits or the steps of scenario-1\.json, then film it /],
    ['bad', FAKE_FFMPEG, /^End the run: the runner stored a frame that cannot be read\./],
    ['ok', FAILING_FFMPEG, /^End the run: ffmpeg did not make the film of scenario-1\./]]) {
    const here = await faked(fake, ffmpeg);
    const done = call(['film', 'scenario-1', '--artifacts', here.plan], here.deps);
    assert.equal(done.status, 3, `${fake}: ${done.out}${done.err}`);
    assert.match(done.out.split('\n')[0], line, fake);
    // The folder .film has no scenario-1, no frame and no list of frames.
    assert.deepEqual(fs.readdirSync(here.film), [], fake);
  }
});

test('film: a film in a session has the highlight of inputs.json, and else the harness\'s', async () => {
  // Catches: a film of a session that ignores Qory Apiary's colour, and a colour that reaches
  // the page unchecked.
  const filmed = async (highlight) => {
    const here = await faked('ok', FAKE_FFMPEG);
    const env = serveHome({ start_artifacts: here.plan, start_commits: [] });
    const inputs = path.join(env.QORY_HARNESS_HOME, 'inputs.json');
    fs.writeFileSync(inputs, JSON.stringify({ ...JSON.parse(fs.readFileSync(inputs, 'utf8')),
      ...(highlight === undefined ? {} : { highlight }) }));
    const spec = path.join(tmp, `film-spec-${++folders}.json`);
    const done = call(['film', 'scenario-1', '--inputs', inputs], { ...here.deps,
      env: { ...here.deps.env, ...env, FILM_SPEC: spec } });
    assert.equal(done.status, 0, done.out + done.err);
    return JSON.parse(fs.readFileSync(spec, 'utf8')).highlight;
  };
  assert.equal(await filmed('#1d4ed8'), '#1d4ed8');
  assert.equal(await filmed(undefined), HIGHLIGHT);
  assert.equal(await filmed('red;}body{display:none'), HIGHLIGHT);
});

test('film steps: each film has the highlight of --highlight, and else the harness\'s', async () => {
  // Catches: a step film that drops the colour that lock wrote into its command. ffmpeg fails,
  // so no later call of ffmpeg writes in the folder of the test.
  const here = await faked('ok', FAILING_FFMPEG);
  const inputs = path.join(tmp, `inputs-${++folders}`);
  const one = scenario('scenario-1', ...ORDERS);
  const file = path.join(inputs, 'demo-script', 'scenario-1', 'v1', 'scenario-1.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(one));
  const highlightOfCall = (args) => {
    const spec = path.join(tmp, `film-spec-${++folders}.json`);
    const output = path.join(tmp, `output-${++folders}`);
    fs.mkdirSync(output);
    const done = call(['film', 'steps', ...args], { ...here.deps, env: { ...here.deps.env,
      FILM_SPEC: spec, QORY_APP_ADDRESS: 'http://127.0.0.1:9/', QORY_STEP_INPUTS: inputs,
      QORY_STEP_OUTPUT: output } });
    assert.equal(done.status, 0, done.out + done.err);
    return JSON.parse(fs.readFileSync(spec, 'utf8')).highlight;
  };
  assert.equal(highlightOfCall(['--highlight', '#1d4ed8']), '#1d4ed8');
  assert.equal(highlightOfCall([]), HIGHLIGHT);
  assert.equal(highlightOfCall(['--highlight', 'red;}body{display:none']), HIGHLIGHT);
});

// stopText returns the first lines of a film call that the limit of the runner stopped,
// run with the dependencies of faked.
async function stopText(fake = 'late', count = 2) {
  const here = await filming([scenario('scenario-1', ...ORDERS)]);
  const deps = { ...here.deps, env: { ...here.deps.env, FILM_FAKE: fake },
    preflight: { ...here.deps.preflight, browsers: [process.execPath], runner: FAKE_RUNNER,
      ffmpegs: [FAKE_FFMPEG] } };
  const done = call(['film', 'scenario-1', '--artifacts', here.plan], deps);
  assert.equal(done.status, 3, done.out + done.err);
  return done.out.split('\n').slice(0, count);
}

test('film: a run that the limit stops prints the film text, not the text of preflight', async () => {
  assert.deepEqual(await stopText(), ['Shorten the waits or the steps of ' +
    'scenario-1.json, then film it again.', '  The film ran past its limit of 535 s.']);
  // The app was loading for most of the time, so the script is not at fault.
  assert.deepEqual(await stopText('loading', 3), ['Make the app load faster.',
    '  The film ran past its limit of 535 s, and the app was loading for 400 s of it.',
    '  Kind: setup']);
});

test('film: a start deadline that ran out before the browser started prints the fix first', async () => {
  const film = await stopText('start');
  assert.deepEqual(film, ['Shorten the sign-in steps of scenario-1.json, or make the app ' +
    'start faster, then film it again.', '  The 120 s for the app start, the sign-in and the ' +
    'browser ran out before the browser started.']);
  // A sign-in that fails after the deadline prints the same lines, not "Check the sign-in".
  const signin = await stopText('signin');
  assert.deepEqual(signin, film);
});

test('running-checks lists the push of the one film', () => {
  const skill = fs.readFileSync(path.join(MODULES,
    'software-factory/skills/running-checks/SKILL.md'), 'utf8');
  assert.ok(skill.includes('<qory> artifact push demo-video --name demo <films>/demo.mp4 ' +
    '<films>/demo.vtt'));
});

test('replay: an open of a step outside the App address fails, and an open under it passes', async () => {
  const opened = [];
  const page = { guard: async () => {}, goto: async (url) => { opened.push(url); } };
  const options = { base: 'http://127.0.0.1:41111/app', origin: 'http://127.0.0.1:41111' };
  const outside = await replay.replay(page, [{ do: 'open', url: '/admin' }], options);
  assert.equal(outside.failure.words, 'action 1 (open /admin) failed: the address is outside ' +
    'the App address http://127.0.0.1:41111/app');
  assert.deepEqual(opened, []);
  const under = await replay.replay(page, [{ do: 'open', url: '/app/orders' }], options);
  assert.equal(under.failure, null);
  assert.deepEqual(opened, ['http://127.0.0.1:41111/app/orders']);
});

test('replay: a resize sets the width of the page and lets a frame pass before the next action', async () => {
  const calls = [];
  const page = { resize: async (width) => { calls.push(`resize ${width}`); },
    evaluate: async (text) => { calls.push(/requestAnimationFrame/.test(text) ? 'frame' : text); },
    click: async (target) => { calls.push(`click ${target}`); } };
  const done = await replay.replay(page, [{ do: 'resize', width: 390 },
    { do: 'click', target: '#menu' }]);
  assert.equal(done.failure, null);
  assert.deepEqual(calls, ['resize 390', 'frame', 'click #menu']);
  // A page that is loading runs no script, and the resize passes.
  page.evaluate = async () => { throw new Error('the page is loading'); };
  assert.equal((await replay.replay(page, [{ do: 'resize', width: 768 }])).failure, null);
  page.resize = async () => { throw new Error('the browser stopped'); };
  const failed = await replay.replay(page, [{ do: 'resize', width: 390 }]);
  assert.equal(failed.failure.words, 'action 1 (resize to 390 px) failed: the browser stopped');
});

test('replay: a reopen ends the session cookies and the tab storage, and keeps the rest, the width and the block', { skip: NO_BROWSER }, async () => {
  // Catches: a sessionStorage that the page writes as it closes, a service worker that answers
  // in place of the empty document, and a page of another origin after the reopen.
  const { Browser } = require(path.join(SKILL, 'lib/browser.cjs'));
  const other = await listen((req, res) => res.end('other'), '127.0.0.1');
  const app = await listen((req, res) => {
    if (req.url === '/worker.js') {
      res.writeHead(200, { 'content-type': 'text/javascript' });
      res.end('addEventListener("activate", (event) => event.waitUntil(clients.claim()));' +
        'addEventListener("fetch", (event) => event.respondWith(fetch(event.request)));');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': req.url === '/visit'
      ? ['ends=1; HttpOnly', 'lasts=1; HttpOnly; Max-Age=600'] : [] });
    res.end(`<p>${req.headers.cookie || 'none'}</p><a href="http://127.0.0.1:${other.port}/">` +
      'out</a><script>onpagehide = () => { sessionStorage.late = 1; };</script>');
  }, '127.0.0.1');
  const origin = `http://127.0.0.1:${app.port}`;
  const browser = new Browser(BROWSER, { origin });
  const act = (page, ...actions) => replay.replay(page, actions, { base: origin, origin,
    actionMs: 2000 });
  try {
    await browser.start(BROWSER_MS);
    const page = await browser.page({ origin });
    assert.equal((await act(page, { do: 'open', url: '/visit' }, { do: 'resize', width: 390 }))
      .failure, null);
    await page.evaluate('sessionStorage.tab = 1; localStorage.site = 1; ' +
      'navigator.serviceWorker.register("/worker.js").then(() => new Promise((done) => { ' +
      'if (navigator.serviceWorker.controller) done(); ' +
      'navigator.serviceWorker.oncontrollerchange = () => done(); }))');
    assert.equal((await act(page, { do: 'reopen' })).failure, null);
    assert.equal(await page.evaluate('location.href + document.body.innerHTML'), 'about:blank');
    assert.equal((await act(page, { do: 'open', url: '/' })).failure, null);
    assert.deepEqual(await page.evaluate('({ cookies: document.querySelector("p").textContent, ' +
      'tab: Object.keys(sessionStorage), site: Object.keys(localStorage), width: innerWidth })'),
    { cookies: 'lasts=1', tab: [], site: ['site'], width: 390 });
    const away = await act(page, { do: 'reopen' }, { do: 'open', url: '/' },
      { do: 'click', target: 'text=out' }, { do: 'wait', text: 'other' });
    assert.equal(away.failure.outside, `http://127.0.0.1:${other.port}`);
  } finally {
    await browser.stop();
    app.server.close();
    other.server.close();
  }
});

test('replay: after the deadline of the start allowance, the next action fails and each wait is cut', async () => {
  const waited = [];
  const page = { guard: async () => {}, click: async (target, ms) => {
    waited.push(ms);
    await new Promise((resolve) => { setTimeout(resolve, 80); });
  } };
  const until = Date.now() + 100;
  const done = await replay.replay(page, [{ do: 'click', target: '#a' },
    { do: 'click', target: '#b' }, { do: 'click', target: '#c' }],
  { base: 'http://127.0.0.1:41111/', origin: 'http://127.0.0.1:41111', actionMs: 60000, until });
  // The first click may wait what is left of 100 ms, not 60 s; the third starts too late.
  assert.ok(waited[0] <= 100, `${waited}`);
  assert.equal(done.failure.place, 2);
  assert.equal(done.failure.why,
    'the time for the start of the app, the browser and the sign-in ran out');
});

test('film: a slow start of the app and a sign-in that waits too long stop the run at the deadline', { skip: NO_BROWSER }, async () => {
  const here = checkout();
  const port = await freePort();
  // The app starts after 1.5 s, and the sign-in waits up to 60 s for a text that never shows.
  const spec = appSpec(here, port, port, { browsers: [BROWSER], browserMs: BROWSER_MS,
    startMs: 5000, limitMs: 120000, runs: [{ setup: [{ do: 'open', url: '/orders' },
      { do: 'wait', text: 'a text that never shows', timeout_ms: 60000 }],
    steps: [[{ do: 'open', url: '/orders' }]], names: [] }] });
  spec.serve.command = `sleep 1.5; APP_PORT=${port} node app/server.cjs`;
  const began = Date.now();
  const ran = await runner(spec);
  const seconds = (Date.now() - began) / 1000;
  const [one] = JSON.parse(ran.out).runs;
  assert.equal(one.ok, false, ran.out);
  assert.equal(one.step, 0);
  assert.equal(one.late, true);
  // The start allowance is 5 s from the start of the runner: the run ends near it, not at 60 s.
  assert.ok(seconds < 20, `${seconds} s`);
});

test('film: the time in which a page of the sign-in loads does not count against the deadline of the start', { skip: NO_BROWSER }, async () => {
  const here = checkout();
  const port = await freePort();
  const app = path.join(here.dir, 'slow.cjs');
  fs.writeFileSync(app, `require('node:http').createServer((req, res) => {
    setTimeout(() => res.end('<p>Orders</p>'), req.url.startsWith('/orders') ? 6000 : 0);
  }).listen(${port}, '127.0.0.1');`);
  const spec = appSpec(here, port, port, { browsers: [BROWSER], browserMs: BROWSER_MS,
    startMs: BROWSER_START_MS, limitMs: 120000, runs: [{ setup: [
      { do: 'open', url: '/orders' }, { do: 'open', url: '/orders?again' },
      { do: 'open', url: '/orders?more' }, { do: 'wait', text: 'Orders' }],
    steps: [], names: [] }] });
  spec.serve.command = `node ${app}`;
  const [one] = JSON.parse((await runner(spec)).out).runs;
  assert.equal(one.ok, true, one.why);
  // A sign-in that fails for another cause, past the deadline only with the loads, is not late.
  spec.runs[0].setup.splice(3, 1, { do: 'open', url: 'http://127.0.0.1:1/' });
  const [other] = JSON.parse((await runner(spec)).out).runs;
  assert.match(other.why, /outside the app/);
  assert.equal(other.late, false);
  // A run that the limit stops says how long the app was loading.
  spec.limitMs = BROWSER_START_MS;
  spec.runs = [{ setup: [{ do: 'open', url: '/' }], names: [], steps: [[{ do: 'open',
    url: '/orders' }, { do: 'open', url: '/orders?again' }, { do: 'open', url: '/orders?more' },
    { do: 'open', url: '/orders?last' }]] }];
  const stopped = JSON.parse((await runner(spec)).out);
  assert.ok(stopped.loadingMs > 5000 && stopped.loadingMs < spec.limitMs, stopped.loadingMs);
  assert.match(stopped.unfinished, /, and the app was loading for \d+ s of it$/);
});

test('film: a start deadline with under 1 s left says the time ran out, not "did not start within 0.1 s"', { skip: NO_BROWSER }, async () => {
  const here = checkout();
  const port = await freePort();
  // The app answers about 2.1 s after the start of the runner, of the 2.5 s of the deadline.
  const spec = appSpec(here, port, port, { browsers: [BROWSER], browserMs: BROWSER_MS,
    startMs: 2500, limitMs: 120000, runs: [{ setup: SIGN_IN, steps: [[{ do: 'open', url: '/orders' }]],
      names: [] }] });
  spec.serve.command = `sleep 1.8; APP_PORT=${port} node app/server.cjs`;
  const [one] = JSON.parse((await runner(spec)).out).runs;
  assert.equal(one.ok, false);
  assert.match(one.why, /^the browser failed: the time for the start ran out/);
  assert.equal(one.late, true);
  assert.doesNotMatch(one.why, /did not start within/);
});

test('film: a machine with no browser exits before it makes the folder, and the earlier film stays', async () => {
  const here = await faked('ok', FAKE_FFMPEG, ['/nonexistent/browser']);
  const earlier = path.join(here.film, 'scenario-1');
  fs.mkdirSync(earlier, { recursive: true });
  fs.writeFileSync(path.join(earlier, 'scenario-1.mp4'), 'earlier film');
  // No runner of a test: the replay program of the demo surface looks for the browser.
  const deps = { ...here.deps, preflight: { ...here.deps.preflight, runner: undefined } };
  const done = call(['film', 'scenario-1', '--artifacts', here.plan], deps);
  assert.equal(done.status, 3, done.out + done.err);
  assert.deepEqual(done.out.split('\n').slice(0, 3), [
    'Add a browser to the dev container, then run preflight again.',
    '  No browser such as /usr/bin/chromium exists on this machine.', '  Kind: outside']);
  assert.equal(fs.readFileSync(path.join(earlier, 'scenario-1.mp4'), 'utf8'), 'earlier film');
  assert.deepEqual(fs.readdirSync(here.film), ['scenario-1']);
  const pages = call(['film', 'pages', '/orders', '--artifacts', here.plan], deps);
  assert.equal(pages.status, 3, pages.out + pages.err);
  assert.equal(fs.existsSync(path.join(here.film, 'pages')), false);
});

test('film: ffmpeg gets what is left of the call, from the start of the call', async () => {
  // A fake clock: the runner takes 583 s of the call, and ffmpeg gets the 5 s that it has at
  // least. After a quick run it gets 90 s. spawnSync records the timeout of the ffmpeg call.
  const limits = [];
  const real = childProcess.spawnSync;
  const realNow = Date.now;
  let offset = 0;
  Date.now = () => realNow() + offset;
  childProcess.spawnSync = (command, args, options) => {
    const done = real(command, args, options);
    if (command === FAKE_FFMPEG) limits.push(options.timeout);
    else if (command === process.execPath) offset = Number(process.env.FILM_OFFSET);
    return done;
  };
  try {
    for (const [late, expected] of [[0, 90000], [583000, 5000]]) {
      process.env.FILM_OFFSET = String(late);
      offset = 0;
      const here = await faked('ok', FAKE_FFMPEG);
      const done = call(['film', 'scenario-1', '--artifacts', here.plan], here.deps);
      assert.equal(done.status, 0, done.out + done.err);
      // The cut before the encode takes a few ms of the same time.
      assert.ok(limits.at(-1) <= expected && limits.at(-1) > expected - 1000, `${limits.at(-1)}`);
      assert.deepEqual(filesOf(path.join(here.film, 'scenario-1')),
        ['scenario-1.mp4', 'scenario-1.vtt', 'shots.json']);
    }
  } finally {
    childProcess.spawnSync = real;
    Date.now = realNow;
    delete process.env.FILM_OFFSET;
  }
});

test('film: a step title is the text of its cue, and a title with an arrow is refused before the film', async () => {
  const text = filmVerb.captions({ steps: [{ title: 'Save A & B' }] }, { starts: [0], end: 1000 });
  assert.ok(text.includes('\nSave A & B\n'), text);
  const one = scenario('scenario-1', ORDERS[0], ORDERS[0]);
  one.steps[1].title = 'Save --> done.';
  const here = await filming([one]);
  const done = call(['film', 'scenario-1', '--artifacts', here.plan], here.deps);
  assert.equal(done.status, 1, done.out + done.err);
  assert.deepEqual(done.out.split('\n').slice(0, 2), [
    'Change the Action of step 2 in the demo scenario so it has no "-->", then film it again.',
    '  A cue of scenario-1.vtt cannot hold "-->", which ends the cue in a player.']);
  assert.equal(fs.existsSync(path.join(here.root, '.film')), false);
});

test('film: a result with 40,000 frames passes from the runner, and its file is removed', () => {
  const fake = path.join(tmp, 'fake-runner.cjs');
  fs.writeFileSync(fake, `const fs = require('fs');
const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
const frames = Array.from({ length: 40000 }, (_, at) => ({
  file: 'f' + String(at + 1).padStart(6, '0') + '.jpg', at: at * 12 }));
const capture = { kind: 'film', frames, starts: [0], end: 481000 };
const result = { app: { started: true, ran: true, why: null }, signIns: [],
  runs: [{ ok: true, step: null, why: null, outside: null, capture }], unfinished: null };
fs.writeFileSync(spec.resultFile, JSON.stringify(result) + '\\n', { flag: 'wx' });
`);
  const here = checkout();
  const io = { env: process.env, preflight: { browsers: [process.execPath], runner: fake } };
  const given = { serve: { command: 'true', url: 'http://127.0.0.1:1/', cwd: here.dir },
    script: script('scenario-1', SIGN_IN), capture: { kind: 'film', dir: here.dir },
    keyFix: KEY_FIX, replay: RUNNER };
  const done = preflight.runScript(io, here.root, given);
  assert.equal(done.run.capture.frames.length, 40000);
  assert.ok(JSON.stringify(done.run.capture).length > 1024 * 1024);
  assert.deepEqual(fs.readdirSync(path.join(here.root, '.reports', 'preflight'))
    .filter((name) => name.startsWith('result-')), []);
  // A runner that writes no JSON ends the run with its exit status, and leaves no file.
  const bad = path.join(tmp, 'bad-runner.cjs');
  fs.writeFileSync(bad, `const fs = require('fs');
fs.writeFileSync(JSON.parse(fs.readFileSync(0, 'utf8')).resultFile, 'not json');
`);
  assert.throws(() => preflight.runScript({ ...io, preflight: { ...io.preflight, runner: bad } },
    here.root, given), /did not finish/);
  assert.deepEqual(fs.readdirSync(path.join(here.root, '.reports', 'preflight'))
    .filter((name) => name.startsWith('result-')), []);
});

test('film: the captions have one cue per step, from the start of the step', () => {
  const steps = [{ title: 'Open it.' }, { title: 'Read it.' }, { title: 'Close it.' }];
  const text = filmVerb.captions({ steps }, { starts: [0, 1250, 61000], end: 3723456 });
  assert.equal(text, 'WEBVTT\n\n1\n00:00:00.000 --> 00:00:01.250\nOpen it.\n\n' +
    '2\n00:00:01.250 --> 00:01:01.000\nRead it.\n\n3\n00:01:01.000 --> 01:02:03.456\n' +
    'Close it.\n');
  assert.equal(filmVerb.stamp(7), '00:00:00.007');
});

test('film: a caption names each stand-in once, at the first step that uses it', () => {
  const steps = [{ title: 'Open the order.' }, { title: 'Pay the order.' },
    { title: 'Read "Paid"' }];
  const of = (standIns) => filmVerb.captions({ steps, stand_ins: standIns },
    { starts: [0, 1000, 2000], end: 3000 }).split('\n').filter((line) => /^[A-Z][a-z]/.test(line));
  assert.deepEqual(of([]), ['Open the order.', 'Pay the order.', 'Read "Paid"']);
  assert.deepEqual(of([{ system: 'payment service', steps: [3, 2] }]), ['Open the order.',
    'Pay the order. Stand-in, not the real payment service.', 'Read "Paid"']);
  assert.deepEqual(of([{ system: 'payment service', steps: [3] },
    { system: 'mail service', steps: [3] }]), ['Open the order.', 'Pay the order.',
    'Read "Paid". Stand-in, not the real payment service. Stand-in, not the real mail service.']);
});

// A page of the capture tests: it records what capture asks of it.
function fakePage() {
  const page = { calls: [], frame: null, status: async () => 200, waits: () => [] };
  page.screenshot = async (format = 'png', { marks = false, whole = false } = {}) => {
    page.calls.push(`screenshot ${format}${marks ? ' marks' : ''}${whole ? ' whole' : ''}`);
    return Buffer.from(format);
  };
  page.showMarks = (colour) => { page.calls.push(`marks ${colour}`); };
  page.resize = async (width) => { page.calls.push(`resize ${width}`); };
  page.watchImages = async () => { page.calls.push('watch images'); };
  page.showImages = async (ms) => { page.calls.push(`show images ${ms}`); };
  page.screencast = async (onFrame) => {
    page.frame = onFrame;
    page.calls.push('screencast');
    return async () => { page.calls.push('stop'); };
  };
  return page;
}

test('capture: a film keeps the frame of each change from the start of step 1, and stops its screencast', async () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'capture-'));
  const page = fakePage();
  const taken = await capture(page, { kind: 'film', dir, highlight: '#1d4ed8' });
  await taken.begin(0);
  page.frame(Buffer.from('a'));
  await taken.end(0);
  await taken.begin(1);
  const done = await taken.finish();
  // The frames of the film have the marks in the highlight.
  assert.deepEqual(page.calls, ['marks #1d4ed8', 'screenshot jpeg marks', 'screencast', 'stop',
    'screenshot jpeg marks']);
  assert.equal(done.kind, 'film');
  assert.deepEqual(done.frames.map((one) => one.file), ['f000001.jpg', 'f000002.jpg',
    'f000003.jpg']);
  assert.equal(done.starts.length, 2);
  assert.equal(done.starts[0], 0);
  assert.equal(done.frames[0].at, 0);
  assert.equal(done.end, done.frames.at(-1).at + 1000);
  assert.equal(fs.readFileSync(path.join(dir, 'f000002.jpg'), 'utf8'), 'a');
});

test('replay: a film gets each click, scroll and open after the first action of a step before it acts, once its target shows', async () => {
  const calls = [];
  const page = { before: async (action) => { calls.push(`before ${action}`); },
    locate: async (target, ms, still, click, stay) => {
      calls.push(`locate ${target} ${still}${stay ? ' stay' : ''}`); },
    quiet: async () => { calls.push('quiet'); },
    click: async (target) => { calls.push(`click ${target}`); },
    goto: async (url) => { calls.push(`goto ${url}`); },
    waitText: async () => { calls.push('wait'); } };
  const actions = [{ do: 'open', url: '/' }, { do: 'click', target: '#a' },
    { do: 'wait', text: 'Saved' }, { do: 'open', url: '/two' }, { do: 'scroll', target: '#b' }];
  const done = await replay.replay(page, actions, { base: 'http://127.0.0.1:1/' });
  assert.equal(done.failure, null);
  assert.deepEqual(calls, ['goto http://127.0.0.1:1/', 'locate #a true', 'quiet', 'before 2',
    'click #a', 'wait', 'before 4', 'goto http://127.0.0.1:1/two', 'locate #b true', 'before 5',
    'locate #b false stay']);
});

test('capture: a step of a film ends 1 s after its last action, and a page at once', async () => {
  const held = async (kind) => {
    const taken = await capture(fakePage(), { kind, widths: [360], imagesMs: 1,
      dir: fs.mkdtempSync(path.join(tmp, 'capture-')) });
    await taken.begin(0);
    const began = Date.now();
    await taken.end(0);
    return Date.now() - began;
  };
  const [film, pages] = await Promise.all(['film', 'pages'].map(held));
  assert.ok(film >= 995 && pages < 500, [film, pages].join(' '));
});

test('capture: a film has the waits of the page from the start of step 1', async () => {
  const page = fakePage();
  const dir = fs.mkdtempSync(path.join(tmp, 'capture-'));
  const taken = await capture(page, { kind: 'film', dir });
  const signIn = Date.now() - 5000;
  await taken.begin(0);
  // The sign-in is no part of the film, and a wait that began in it starts with the film.
  page.waits = () => [[signIn, signIn + 1000], [signIn, signIn + 5400]];
  const { waits } = await taken.finish();
  assert.equal(waits.length, 1);
  assert.equal(waits[0].from, 0);
  assert.ok(waits[0].to > 200 && waits[0].to <= 400, JSON.stringify(waits));
});

test('capture: a film shows the page before an action for 4 frames more, and says when', async () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'capture-'));
  const page = fakePage();
  const taken = await capture(page, { kind: 'film', dir });
  await taken.begin(0);
  await taken.begin(1);
  await page.before(3);
  const { before, frames } = await taken.finish();
  assert.deepEqual(before, [{ step: 2, action: 3, at: frames[1].at + 40 }]);
  assert.ok(frames[2].at - frames[1].at >= 155, JSON.stringify(frames));
});

test('capture: a film of 8 steps that run past 151 s keeps every frame of a page that paints 56 times a second, and its captions end within it', async () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'capture-'));
  const page = fakePage();
  const realNow = Date.now;
  const realWait = global.setTimeout;
  let now = 1000000;
  Date.now = () => now;
  global.setTimeout = (done) => setImmediate(done);
  try {
    const taken = await capture(page, { kind: 'film', dir });
    // Steps of 58 s each: they start at 0, 58, 116, 174 ... 406 s, and the last ends at 464 s.
    const starts = Array.from({ length: 8 }, (_, at) => 58000 * at);
    const origin = now;
    let sent = 0;
    for (let at = 0; at < 8; at += 1) {
      now = origin + starts[at];
      await taken.begin(at);
      for (let paint = Math.ceil(starts[at] * 56 / 1000) + 1;
        paint * 1000 / 56 < starts[at] + 58000; paint += 1) {
        now = origin + Math.round(paint * 1000 / 56);
        page.frame(Buffer.from('p'));
        sent += 1;
      }
      await taken.end(at);
    }
    now = origin + 464000;
    const done = await taken.finish();
    // The first and the last frame come from a screenshot: no painted frame is dropped.
    assert.equal(done.frames.length, sent + 2);
    assert.equal(fs.readdirSync(dir).length, sent + 2);
    assert.ok(sent > 9000 && done.frames.at(-1).at > 151000);
    assert.deepEqual(done.starts, starts);
    const steps = starts.map((_, at) => ({ title: `Step ${at + 1}.` }));
    const text = filmVerb.captions({ steps }, done);
    const cues = [...text.matchAll(/^(\d\d:\d\d:\d\d\.\d{3}) --> (\d\d:\d\d:\d\d\.\d{3})$/gm)];
    const ms = (time) => ((Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))) * 60 +
      Number(time.slice(6))) * 1000;
    assert.equal(cues.length, 8);
    for (const [, from, to] of cues) assert.ok(ms(from) < done.end && ms(to) <= done.end, text);
    assert.equal(ms(cues[7][2]), done.end);
  } finally {
    Date.now = realNow;
    global.setTimeout = realWait;
  }
});

test('capture: pages take the page after each step at each width', async () => {
  const other = fs.mkdtempSync(path.join(tmp, 'capture-'));
  const wide = fakePage();
  const pages = await capture(wide, { kind: 'pages', dir: other,
    widths: [360, 1280], imagesMs: 8000, pageMs: 60000, until: Date.now() + 90000 });
  await pages.begin(0);
  await pages.end(0);
  assert.deepEqual(wide.calls, ['watch images', 'resize 360', 'show images 8000',
    'screenshot png whole', 'resize 1280', 'show images 8000', 'screenshot png whole',
    'resize 1280']);
  // A page that answers with an error gets no picture, and the next one its number.
  wide.status = async () => 404;
  await pages.end(1);
  wide.status = async () => 200;
  await pages.end(2);
  assert.deepEqual(await pages.finish(), { kind: 'pages', files: ['pages-1-360.png',
    'pages-1-1280.png', 'pages-2-360.png', 'pages-2-1280.png'],
  refused: [{ step: 2, status: 404 }], reached: 1 });
  // A page after the first is begun only when the time has room for the longest page.
  assert.equal(await pages.begin(1), true);
  const late = await capture(fakePage(), { kind: 'pages', dir: other, widths: [360], imagesMs: 1,
    pageMs: 60000, until: Date.now() + 30000 });
  assert.equal(await late.begin(0), true);
  assert.equal(await late.begin(1), false);
  assert.equal((await late.finish()).reached, 1);
});

// serveHome writes inputs.json with qory in a new home, and returns the env of a session in it.
function serveHome(qory) {
  const home = path.join(tmp, `home-${++folders}`);
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, 'inputs.json'), JSON.stringify({ qory: {
    run_id: 'run_1', harness_extensions: {}, start_artifacts: '', ...qory } }));
  return { ...process.env, QORY_RUN_ID: '', QORY_HARNESS_HOME: home };
}

// serveCalls returns the checkout of a call of preflight, demo run, film and film pages, with
// a draft of scenario-1 and a build plan with a serve command and no App address, and the
// verb, the argv and the workflow of each.
function serveCalls() {
  const here = checkout();
  assert.equal(childProcess.spawnSync('git', ['-C', here.dir, 'init', '-q']).status, 0);
  fs.mkdirSync(path.join(here.root, '.demo'), { recursive: true });
  fs.writeFileSync(path.join(here.root, '.demo', 'scenario-1.json'),
    JSON.stringify(script('scenario-1', SIGN_IN)));
  const pinned = pinnedPlan([], 'node app/server.cjs');
  return { here, calls: [['preflight', ['preflight', '--artifacts', pinned], 'Build'],
    ['demo run', ['demo', 'run', 'scenario-1', '--artifacts', pinned], 'Build'],
    ['film', ['film', 'scenario-1', '--artifacts', pinned], 'record-demos'],
    ['film pages', ['film', 'pages', '/', '--artifacts', pinned], 'implement-plan']] };
}

test('preflight, demo run and film pages put back a tracked file that the app changes', () => {
  // Catches: a block that a dev server adds to AGENTS.md, for which freeze refuses the step.
  const { here } = serveCalls();
  const git = (...args) => childProcess.execFileSync('git', ['-C', here.dir, '-c', 'user.name=t',
    '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8' });
  fs.writeFileSync(path.join(here.dir, 'AGENTS.md'), 'one\n');
  git('add', 'AGENTS.md', 'app');
  git('commit', '-q', '-m', 'start');
  const pinned = pinnedPlan(['App address: `http://127.0.0.1:4911/`'], 'node app/server.cjs');
  demoScript(here.root);
  // A runner in place of the replay program: the app that it starts writes AGENTS.md.
  const runner = path.join(tmp, `writes-${++folders}.cjs`);
  fs.writeFileSync(runner, `const fs = require('fs');
    const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
    if (spec.serve) fs.appendFileSync(spec.serve.cwd + '/AGENTS.md', 'two\\n');
    fs.writeFileSync(spec.resultFile, JSON.stringify({ part: 'the browser', app: { started: true },
      signIns: (spec.setups || []).map(() => ({ ok: true })),
      runs: (spec.runs || []).map(({ capture }) => {
        const widths = capture && capture.kind === 'pages' ? capture.widths : [];
        const files = widths.map((width) => 'pages-1-' + width + '.png');
        for (const file of files) fs.writeFileSync(capture.dir + '/' + file, 'png');
        return { ok: true, capture: { files, sizes: [], reached: 1 } };
      }) }));`);
  const deps = { cwd: here.dir, artifacts: [here.root], preflight: { runner } };
  for (const argv of [['preflight'], ['demo', 'run', 'scenario-1'], ['film', 'pages', '/']]) {
    const got = call([...argv, '--artifacts', pinned], deps);
    assert.equal(got.status, 0, `${argv}: ${got.out}${got.err}`);
    const lines = got.out.trim().split('\n');
    if (argv[0] === 'film') {
      assert.equal(lines[0], 'Restored 1 path that the app changed: "AGENTS.md".');
    } else {
      assert.deepEqual(lines.slice(-4, -2), ['Leave this file as it is: it changed during this ' +
        'check and was put back.', '  "AGENTS.md"'], `${argv}: ${got.out}`);
    }
    assert.equal(fs.readFileSync(path.join(here.dir, 'AGENTS.md'), 'utf8'), 'one\n');
    assert.equal(git('status', '--porcelain', 'AGENTS.md'), '');
  }
});

const NO_ADDRESS = 'Add the line "App address: <url>" to ## Summary of the build plan, then ' +
  'push it.';

test('preflight, demo run, film and film pages in a review session start no serve command',
  () => {
  // Catches: a review session that starts the serve command of the checkout under review, and
  // a line that names another workflow than the one that runs the verb. Only the object
  // review_session marks a review session; step results beside it change nothing.
  const { here, calls } = serveCalls();
  const deps = { cwd: here.dir, artifacts: [here.root] };
  for (const [verb, argv, workflow] of calls) {
    for (const steps of [{}, { step_results: path.join(tmp, 'steps') }]) {
      const qory = { review_session: { reports: path.join(tmp, 'r') }, ...steps };
      const got = call(argv, { ...deps, env: serveHome(qory) });
      assert.equal(got.status, 3, `${verb}: ${got.out}`);
      assert.deepEqual(got.out.split('\n').slice(0, 2), [`Run ${verb} in ${workflow}: a ` +
        'review session runs no command from the checkout.', '  $QORY_HARNESS_HOME/inputs.json ' +
        'has qory.review_session, so the session reviews the change and runs no code from it.']);
    }
    // Started outside a home, the file of --inputs marks it.
    const home = serveHome({ review_session: { reports: path.join(tmp, 'r') },
      start_commits: [{ path: here.dir, commit: 'a'.repeat(40) }] });
    const inputs = path.join(home.QORY_HARNESS_HOME, 'inputs.json');
    const given = call([...argv, '--inputs', inputs],
      { ...deps, env: { ...home, QORY_HARNESS_HOME: '' } });
    assert.equal(given.status, 3, `${verb}: ${given.out}`);
    assert.deepEqual(given.out.split('\n').slice(0, 2), [`Run ${verb} in ${workflow}: a ` +
      'review session runs no command from the checkout.', '  The file of --inputs has ' +
      'qory.review_session, so the session reviews the change and runs no code from it.']);
  }
});

test('preflight, demo run, film and film pages off the base start no serve command', () => {
  // Catches: a later round of write-acceptance-checks that starts the app of Build's commits.
  const { here, calls } = serveCalls();
  const env = serveHome({ workflow: { name: 'write-acceptance-checks' },
    branch_base: { commit: 'b'.repeat(40), tree: 'c'.repeat(40) },
    start_commits: [{ path: here.dir, commit: 'a'.repeat(40) }] });
  for (const [verb, argv] of calls) {
    const got = call(argv, { cwd: here.dir, artifacts: [here.root], env });
    assert.equal(got.status, 3, `${verb}: ${got.out}`);
    assert.deepEqual(got.out.split('\n').slice(0, 2), [`Run no ${verb} on this checkout: ` +
      'Verify runs the locked checks first.', `  The start commit is ${'a'.repeat(12)}, and ` +
      `the commit where the work branch was cut is ${'b'.repeat(12)}: the checkout can have ` +
      'Build\'s commits.']);
  }
});

test('preflight, demo run, film and film pages stop in a review session before the rule for ' +
  'Build\'s commits', () => {
  // Catches: the rule's stop before the stop of a review session, which run and probe check
  // first.
  const { here, calls } = serveCalls();
  const env = serveHome({ review_session: { reports: path.join(tmp, 'r') },
    workflow: { name: 'write-acceptance-checks' },
    branch_base: { commit: 'b'.repeat(40), tree: 'c'.repeat(40) },
    start_commits: [{ path: here.dir, commit: 'a'.repeat(40) }] });
  for (const [verb, argv, workflow] of calls) {
    const got = call(argv, { cwd: here.dir, artifacts: [here.root], env });
    assert.equal(got.status, 3, `${verb}: ${got.out}`);
    assert.equal(got.out.split('\n')[0], `Run ${verb} in ${workflow}: a review session runs ` +
      'no command from the checkout.');
  }
});

test('preflight, film and film pages in record-demos run as outside a session, off the base ' +
  'too', () => {
  // Catches: a stop that also applies to record-demos, which films the app of the change, and
  // step results taken as the mark of a review session: as the first session of a Verify run,
  // record-demos has qory.step_results and no qory.review_session.
  // In the run, the build plan is the one of qory.start_artifacts, which --inputs gives; outside
  // a run, a home with no inputs.json, the same call reads the same plan.
  const { here, calls } = serveCalls();
  const pinned = calls[0][1].at(-1);
  for (const steps of [{}, { step_results: path.join(tmp, 'steps') }]) {
    const env = serveHome({ workflow: { name: 'record-demos' },
      branch_base: { commit: 'b'.repeat(40), tree: 'c'.repeat(40) },
      start_commits: [{ path: here.dir, commit: 'a'.repeat(40) }], start_artifacts: pinned,
      ...steps });
    const inputs = path.join(env.QORY_HARNESS_HOME, 'inputs.json');
    for (const [verb, given] of calls.filter(([one]) => one !== 'demo run')) {
      const argv = [...given, '--inputs', inputs];
      const deps = { cwd: here.dir, artifacts: [here.root] };
      const got = call(argv, { ...deps, env });
      const outside = call(argv, { ...deps, env: { ...env, QORY_HARNESS_HOME: '' } });
      assert.equal(got.status, 3, `${verb}: ${got.out}`);
      assert.equal(got.out.split('\n')[0], NO_ADDRESS);
      assert.deepEqual([got.status, got.out], [outside.status, outside.out]);
    }
  }
});
