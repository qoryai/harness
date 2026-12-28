// The part of the end check that every runtime's entry file shares: it picks the artifact
// folder and runs `checks.cjs end` on it. Each entry file, end-gate-<runtime>.cjs, turns the
// result into what its runtime reads from a hook that runs when the session tries to end.
//
// The artifact folder is /tmp/qory-artifacts in a run, when QORY_RUN_ID is set and the
// folder exists, as checks.cjs lists. Else it is .qory/artifacts under the first folder that
// has .qory/artifacts, from CLAUDE_PROJECT_DIR up when it is set, else from the working
// folder up, up to the folder with .git or /. So a session in a subfolder of the checkout
// checks the checkout's folder. Claude Code gives the project folder as the hook's argument,
// and its entry files set CLAUDE_PROJECT_DIR to it. checks.cjs end checks nothing outside a run,
// when the harness home has no inputs.json, so a /tmp/qory-artifacts left from an earlier run
// never stops a session outside a run.
//
// The entry file lies at <home>/hooks/, where <home> is the composed harness. hook-env.cjs
// sets QORY_HARNESS_HOME to <home>, from the entry file's path.
// checks.cjs lies at <home>/modules/core/skills/running-a-workflow/checks.cjs.
//
// In a run, qory writes a copy of the run's inputs.json at $QORY_HARNESS_HOME/inputs.json.
// When QORY_HARNESS_HOME is an absolute path and that file exists, the hook runs
// `end <folder> --inputs <file>`, so that end reads the extensions of the harness from the
// same file as the push check; else `end <folder>`, which reads .qory/harness-report.json of
// the working folder.
//
// In the session of a hook's agent, when that file has the member qory.hook_session, the hook
// runs no check and lets the session end: qory checks the report of the hook after its agent
// exits.
'use strict';

const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const RUN_FOLDER = '/tmp/qory-artifacts';

// The most time, in ms, of the end check: QORY_READ_MS of lib/base.cjs, 170 s, added once, as a
// budget adds one read's limit once, and 170 s for the rest, the verdict of 100 s included.
// The end hook of each runtime ends at 350 s.
const CHECK_MS = 340000;

// readInput returns the JSON object that the runtime wrote to stdin, or {}.
function readInput() {
  try {
    const data = JSON.parse(fs.readFileSync(0, 'utf8'));
    return data !== null && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

// base returns the folder whose .qory/artifacts a session in the working folder cwd uses:
// the first folder that has .qory/artifacts, from CLAUDE_PROJECT_DIR up when it is set,
// else from cwd up, up to the folder with .git or /, and the start when none has.
function base(cwd, env = process.env) {
  const start = env.CLAUDE_PROJECT_DIR || cwd;
  for (let at = path.resolve(start); ;) {
    if (fs.existsSync(path.join(at, '.qory', 'artifacts'))) return at;
    const parent = path.dirname(at);
    if (parent === at || fs.existsSync(path.join(at, '.git'))) return start;
    at = parent;
  }
}

// inputsFile returns $QORY_HARNESS_HOME/inputs.json of env when the variable is an absolute
// path and the file exists, else null. A relative value is ignored, because the hook and the
// end check could resolve it against different folders.
function inputsFile(env = process.env) {
  if (!env.QORY_HARNESS_HOME || !path.isAbsolute(env.QORY_HARNESS_HOME)) return null;
  const file = path.join(env.QORY_HARNESS_HOME, 'inputs.json');
  return fs.existsSync(file) ? file : null;
}

// The most bytes of inputs.json that qoryInputs reads.
const INPUTS_MAX = 1024 * 1024;

// qoryInputs returns the member qory of the inputs.json of inputsFile when it is an object, or
// null. A link, a file that is no regular file or no JSON, and one of more than INPUTS_MAX
// bytes count as no file.
function qoryInputs(env = process.env) {
  const file = inputsFile(env);
  if (!file) return null;
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > INPUTS_MAX) return null;
    const qory = JSON.parse(fs.readFileSync(file, 'utf8')).qory;
    return qory !== null && typeof qory === 'object' ? qory : null;
  } catch {
    return null;
  }
}

// The member of qory in inputs.json that qory writes in the session of a hook's agent: an
// object whose member report is the absolute path of the hook's report file.
const HOOK_SESSION = 'hook_session';

// hookSession reports whether the inputs.json of inputsFile has the member qory.hook_session,
// with any value: the session of a hook's agent.
function hookSession(env = process.env) {
  const qory = qoryInputs(env);
  return Boolean(qory) && Object.hasOwn(qory, HOOK_SESSION);
}

// folder returns the artifact folder for a session in the working folder cwd. run is the
// folder of a run, RUN_FOLDER unless the caller sets another.
function folder(cwd, env = process.env, run = RUN_FOLDER) {
  if (env.QORY_RUN_ID && fs.existsSync(run)) return run;
  return path.join(base(cwd, env), '.qory', 'artifacts');
}

// CRASHED is the exit status of RUNNER when checks.cjs throws, at load or while it runs. The
// script never returns it. Node exits 1 when a script cannot load, the same status as
// findings, so a session would go on with no check counted; RUNNER keeps the two apart.
const CRASHED = 4;

// RUNNER loads checks.cjs, given as its first argument, and runs main(['end', <folder>]), with
// --inputs and the third argument after them when it is given.
// It sets process.argv as a start of checks.cjs would, because main finds the plugin folder
// from process.argv[1]. Any exception, also one thrown later from a callback, exits CRASHED
// with the fix on the first line, since a log often keeps only that line. Only the first
// exception is printed. The text of a value that cannot be turned into a string is
// "unprintable error".
const RUNNER = `'use strict';
const [checks, folder, inputs] = process.argv.slice(1);
const args = ['end', folder, ...(inputs ? ['--inputs', inputs] : [])];
process.argv = [process.argv[0], checks, ...args];
let crashed = false;
function crash(error) {
  process.exitCode = ${CRASHED};
  if (crashed) return;
  crashed = true;
  let first = 'unprintable error';
  let stack = first;
  try {
    const message = error instanceof Error ? String(error.message) : String(error);
    first = message.split('\\n')[0];
    stack = error instanceof Error && error.stack ? String(error.stack) : message;
  } catch {}
  process.stderr.write('Send this error to the harness maintainers: the end check crashed, ' +
    'so the session ended without checking its drafts and reports.\\n' +
    \`Error: \${first}\\n\${stack}\\n\`);
}
process.on('uncaughtException', crash);
try {
  process.exitCode = require(checks).main(args);
} catch (error) {
  crash(error);
}
`;

// The most characters of the reason of fault.json, which qory reads.
const FAULT_MAX = 500;

// faultCause returns why the end check of ran, the result of spawnSync, checked nothing, for
// the reason of fault.json: the script crashed, or exited 2 or 3. It returns null for any
// other result. A spawn error, the time limit and a signal give none: after a slow escalate,
// the session's points must stay the end of the run.
function faultCause(ran) {
  const first = (text) => String(text || '').split('\n').map((line) => line.trim())
    .find(Boolean);
  if (ran.status === CRASHED) {
    const line = String(ran.stderr || '').split('\n').find((one) => one.startsWith('Error: '));
    return `its script crashed with the error ${line ? line.slice(7) : 'unprintable error'}`;
  }
  if (ran.status === 2) return 'its script got arguments that it does not take';
  if (ran.status === 3) {
    const line = first(ran.stdout) || first(ran.stderr);
    return `its script could not read an input${line ? `, and printed: ${line}` : ''}`;
  }
  return null;
}

// writeFault writes {"reason": "The run stopped at the end check, because <cause>.", "module":
// "core"} to fault.json in the outbox folder of qory.outbox of inputs.json, as qoryInputs
// reads it, so that qory ends the run as a fault of the harness. It returns true when it wrote
// the file. It writes nothing when qory.outbox is no absolute path, when the outbox folder or
// the folder above it is a link, or when fault.json exists: an end check before this one wrote
// it, with its cause. It repeats the rules of writeFault of lib/outbox.cjs and requires no file
// of the checks script, because a crash of those files can be the cause that it writes.
function writeFault(env, cause) {
  const qory = qoryInputs(env);
  const outbox = qory && qory.outbox;
  if (typeof outbox !== 'string' || !path.isAbsolute(outbox)) return false;
  const folder = path.normalize(outbox);
  const linked = (part) => {
    try {
      return fs.lstatSync(part).isSymbolicLink();
    } catch {
      return false;
    }
  };
  const text = `The run stopped at the end check, because ${cause}`.replace(/\s+/g, ' ').trim();
  const reason = [...text].length > FAULT_MAX ? `${[...text].slice(0, FAULT_MAX - 1).join('')}…`
    : `${text}${text.endsWith('.') ? '' : '.'}`;
  try {
    if (linked(path.dirname(folder)) || linked(folder)) return false;
    fs.mkdirSync(folder, { recursive: true });
    if (linked(path.dirname(folder)) || linked(folder)) return false;
    const { O_WRONLY, O_CREAT, O_EXCL, O_NOFOLLOW } = fs.constants;
    const fd = fs.openSync(path.join(folder, 'fault.json'),
      O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o644);
    try {
      fs.writeSync(fd, `${JSON.stringify({ reason, module: 'core' }, null, 2)}\n`);
    } finally {
      fs.closeSync(fd);
    }
    return true;
  } catch {
    return false;
  }
}

// The form of QORY_SESSION, the number of the session in the run, as end of checks.cjs reads it.
const SESSION = /^[1-9][0-9]{0,5}$/;

// endedOnVerdict reports whether .reports/end.json of the artifact folder root records a
// verdict of this session, the number of qory.session of inputs.json, as on the computer of a
// member, else QORY_SESSION of env: under verdicts, a version above each one that
// it records for another session, as end of checks.cjs counts it. Only an end call writes that
// file: its versions are the escalate that end stored, such as at its third failed check, and
// each verdict that an end call of the session found. A fault.json would then end the run a
// second time. It reads only these files, with fs, for the reason of writeFault. With no valid
// number or no end.json, it returns false.
function endedOnVerdict(root, env = process.env) {
  const { session: own } = qoryInputs(env) || {};
  const session = own === undefined ? env.QORY_SESSION : String(own);
  if (typeof session !== 'string' || !SESSION.test(session)) return false;
  let verdicts;
  try {
    verdicts = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'end.json'), 'utf8'))
      .verdicts;
  } catch {
    return false;
  }
  if (verdicts === null || typeof verdicts !== 'object') return false;
  const version = (number) => (Number.isInteger(number) && number > 0 ? number : 0);
  const mine = version(verdicts[session]);
  return mine > 0 && Object.entries(verdicts).every(([other, number]) => other === session ||
    !SESSION.test(other) || version(number) < mine);
}

// endedOnPoints reports whether the artifact folder root has a points.json of this session:
// one whose sha256 and time of last change differ from the mark of left of .reports/end.json,
// which end writes for a points.json left from an earlier step or session. A file that cannot
// be read counts as one. The session then ended through "Points" and ran its verdict itself,
// also when every end call failed before it wrote end.json. It repeats how end of checks.cjs
// reads left, with fs and node:crypto, for the reason of writeFault.
function endedOnPoints(root) {
  const points = path.join(root, 'points.json');
  if (!fs.existsSync(points)) return false;
  let left;
  try {
    left = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'end.json'), 'utf8')).left;
  } catch {
    return true;
  }
  if (left === null || typeof left !== 'object' || typeof left.sha256 !== 'string' ||
    typeof left.mtime !== 'number') return true;
  try {
    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(points)).digest('hex');
    return sha256 !== left.sha256 || fs.statSync(points).mtimeMs !== left.mtime;
  } catch {
    return true;
  }
}

// check runs `checks.cjs end` through RUNNER and returns { status, text }. status is that of
// checks.cjs: 0 when the session may end, 1 while it must go on with text; CRASHED when the
// script threw; any other number, or null when the script could not run, for another
// failure of the check itself. Every status but 0 and 1 ends the session in each entry file.
// For a check that crashed, or exited 2 or 3, it also writes fault.json to the outbox folder,
// when inputs.json gives one, endedOnVerdict finds no verdict of the session and endedOnPoints
// no points.json of it, and adds a line on it to text.
// In the session of a hook's agent it runs no check and returns { status: 0, text: '' }.
function check({ cwd, script = process.argv[1], env = process.env } = {}) {
  if (hookSession(env)) return { status: 0, text: '' };
  const home = path.resolve(path.dirname(script), '..');
  const checks = path.join(home, 'modules', 'core', 'skills', 'running-a-workflow', 'checks.cjs');
  const work = cwd && fs.existsSync(cwd) ? cwd : process.cwd();
  const inputs = inputsFile(env);
  const root = folder(work, env);
  const ran = childProcess.spawnSync(process.execPath,
    ['-e', RUNNER, checks, root, ...(inputs ? [inputs] : [])],
    { cwd: work, env, encoding: 'utf8', timeout: CHECK_MS });
  // On a crash the fix comes first, before any text that checks.cjs printed.
  const parts = ran.status === CRASHED ? [ran.stderr, ran.stdout] : [ran.stdout, ran.stderr];
  let text = parts.map((part) => part || '').join('').trim();
  if (ran.error) return { status: null, text: `The end check could not run: ${ran.error.message}` };
  const cause = faultCause(ran);
  if (cause && !endedOnVerdict(root, env) && !endedOnPoints(root) && writeFault(env, cause)) {
    text = `${text}${text ? '\n' : ''}Wrote fault.json to the outbox folder, so the run stops ` +
      'as a fault of the harness.';
  }
  return { status: ran.status, text };
}

// rootOf returns the working folder of the run, as root of adapter, the runtime adapter, reads
// it from env or start, the folder that the hook process runs in, read through its links and
// in the case of its name on the disk, or null when none is known. It never reads the cwd of
// the hook's input, which on Codex is the folder that the model gives a shell call
// (core/src/tools/handlers/unified_exec/exec_command.rs:349-364 of Codex 0.167.2).
function rootOf(adapter, env, start = process.cwd()) {
  const dir = adapter.root(env, start);
  if (typeof dir !== 'string' || dir === '') return null;
  try {
    return fs.realpathSync.native(dir);
  } catch {
    return null;
  }
}

// clearCache invalidates the cache of the lock in root, when its folder exists, as
// lib/lock-cache.cjs of the harness home of script, the hook's path, does, so that the next
// session pulls the lock. It keeps the hold file, which an agent that still runs, as on Codex,
// may hold.
function clearCache(root, script = process.argv[1]) {
  try {
    const cache = require(path.join(path.resolve(path.dirname(script), '..'), 'modules', 'core',
      'skills', 'running-a-workflow', 'lib', 'lock-cache.cjs'));
    if (fs.existsSync(cache.filesOf(root).dir)) cache.invalidate(root);
  } catch {
    // A home with no cache code, or a folder that cannot be written, keeps no cache.
  }
}

module.exports = { readInput, base, folder, inputsFile, qoryInputs, HOOK_SESSION, hookSession,
  check, rootOf, clearCache, CHECK_MS };
