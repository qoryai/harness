// The supervisor of one command of a check, which lib/runner.cjs starts with node and waits
// for. It reads { command, paths, args, cwd, limitMs, log, proc, interrupt, memoryEvents } as JSON
// on stdin, runs `sh -c '<command> "$@"' sh <paths>`, or with args `sh -c '<command>' sh <args>`,
// so that the command reads args as $1, $2 and on, in a new process group, with stdout and stderr
// in the file log, and stops the whole group at limitMs: SIGTERM, then SIGKILL 5 seconds later.
// When the command exits, it stops what the command left running in the group.
//
// With interrupt true, the group first gets SIGINT at limitMs, as Ctrl+C sends it, and up to 5
// seconds to end, so that a test tool writes its result file. SIGTERM comes after that. A shell
// that ends on SIGINT before the test tool does not shorten this time.
//
// A process that calls setsid leaves the group. So the command runs with the variable MARK
// set to a random value, which its child processes inherit, and when the command exits or
// the limit stops it, the supervisor stops each process whose environment in proc, the
// folder of the process table, has that value: SIGTERM, then SIGKILL after the grace. proc
// is /proc on Linux; only a test sets it. On macOS, with no proc, only the group stops. A
// process whose environ cannot be read counts as another user's. A process that removes MARK
// from its environment, by `unset`, `env -u` or `env -i`, keeps running: the mark stops
// processes left running by accident, not ones that hide on purpose.
//
// The command runs with the environment of the supervisor without the variables that mark an
// agent, the names of each runtime in agent-variables.json of this skill, such as CLAUDECODE
// or AI_AGENT. A tool that acts otherwise for an agent, such as a dev server that stops to
// show a notice, then acts in a check as on a person's machine.
//
// It prints { exit, signal, timedOut, error, ms, escaped, oomKilled } as JSON on stdout, the one
// line it prints: escaped counts the marked processes that still ran after the SIGKILL. A shell
// that waits for the command, such as dash on Ubuntu, gives a signal as the exit 128 plus
// its number, so the exits 129 to 143 count as the signals 1 to 15.
//
// oomKilled is true when the kernel ended a process for lack of memory between the start of the
// command and this line, also when the command then exits 0: the count oom_kill in memoryEvents
// rose. memoryEvents is /sys/fs/cgroup/memory.events on Linux; only a test sets it. The count is
// that of the whole container, so a process of another command counts too. With no such file or
// count, oomKilled is false.
'use strict';

const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const GRACE = 5000;
// The wait between two reads of the process table, and the most rounds of SIGKILL.
const POLL = 100;
const KILL_ROUNDS = 10;
const MARK = 'QORY_CHECK_MARK';
const AGENT_VARIABLES = new Set(Object.values(require('../agent-variables.json')).flat());

// commandEnv returns env without each variable of AGENT_VARIABLES, matched by its whole name,
// and with MARK set to value.
const commandEnv = (env, value) => ({
  ...Object.fromEntries(Object.entries(env).filter(([name]) => !AGENT_VARIABLES.has(name))),
  [MARK]: value,
});

// oomKills returns the count oom_kill of file, a memory.events of a cgroup, or NaN for none.
function oomKills(file) {
  try {
    return Number(/^oom_kill (\d+)$/m.exec(fs.readFileSync(file, 'utf8'))[1]);
  } catch {
    return NaN;
  }
}

// signalOf returns the name of the signal that code, the exit of a shell, stands for, or null.
const signalOf = (code) => {
  const number = code - 128;
  if (code === null || number < 1 || number > 15) return null;
  const found = Object.entries(os.constants.signals).find(([, value]) => value === number);
  return found ? found[0] : null;
};

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// marker returns the functions that find and stop the processes whose environment in proc
// has MARK=value: marked() returns their pids, and signal(pids, name) sends each of them name.
function marker(proc, value) {
  const needle = Buffer.from(`\0${MARK}=${value}\0`);
  const alive = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      return error.code === 'EPERM';
    }
  };
  const has = (pid) => {
    try {
      const env = fs.readFileSync(path.join(proc, String(pid), 'environ'));
      return Buffer.concat([Buffer.from([0]), env, Buffer.from([0])]).includes(needle) &&
        alive(pid);
    } catch {
      return false;
    }
  };
  const marked = () => {
    let names;
    try {
      names = fs.readdirSync(proc);
    } catch {
      return [];
    }
    return names.filter((name) => /^[1-9][0-9]*$/.test(name)).map(Number)
      .filter((pid) => pid !== process.pid && has(pid));
  };
  // A pid that ended and came back as another process between the read and the signal has
  // no mark, so signal reads the environment again just before each signal.
  const signal = (pids, name) => {
    for (const pid of pids) {
      if (!has(pid)) continue;
      try {
        process.kill(pid, name);
      } catch {
        // The process ended.
      }
    }
  };
  return { marked, signal };
}

function main() {
  const spec = JSON.parse(fs.readFileSync(0, 'utf8'));
  const started = Date.now();
  const out = fs.openSync(spec.log, 'w');
  const proc = spec.proc === undefined ? (process.platform === 'linux' ? '/proc' : null)
    : spec.proc;
  const memoryEvents = spec.memoryEvents === undefined
    ? (process.platform === 'linux' ? '/sys/fs/cgroup/memory.events' : null) : spec.memoryEvents;
  const value = crypto.randomBytes(16).toString('hex');
  const marks = proc ? marker(proc, value) : { marked: () => [], signal: () => {} };
  let child;
  let timedOut = false;
  let stoppedAt = null;
  let interruptedAt = null;
  let interrupting;
  let done = false;
  const stop = (signal) => {
    if (!child || !child.pid) return;
    try {
      process.kill(-child.pid, signal);
    } catch {
      // The group has no process left.
    }
  };
  const running = () => {
    try {
      process.kill(-child.pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  // sweep stops the marked processes, SIGTERM first and SIGKILL once the grace from the
  // first stop has passed, and returns how many still run after the last SIGKILL.
  const sweep = async () => {
    let pids = marks.marked();
    if (!pids.length) return 0;
    if (stoppedAt === null) stoppedAt = Date.now();
    marks.signal(pids, 'SIGTERM');
    while (Date.now() < stoppedAt + GRACE && pids.length) {
      await sleep(POLL);
      pids = marks.marked();
    }
    for (let round = 0; round < KILL_ROUNDS && pids.length; round += 1) {
      marks.signal(pids, 'SIGKILL');
      await sleep(POLL);
      pids = marks.marked();
    }
    return pids.length;
  };
  const report = (result) => {
    if (done) return;
    done = true;
    fs.writeSync(1, `${JSON.stringify({ ...result, timedOut, ms: Date.now() - started,
      oomKilled: oomKills(memoryEvents) > killsBefore })}\n`);
    process.exit(0);
  };
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
    process.on(signal, () => {
      stop('SIGKILL');
      marks.signal(marks.marked(), 'SIGKILL');
      process.exit(1);
    });
  }
  const shell = spec.args ? ['-c', spec.command, 'sh', ...spec.args]
    : ['-c', `${spec.command} "$@"`, 'sh', ...spec.paths];
  const killsBefore = oomKills(memoryEvents);
  child = childProcess.spawn('/bin/sh', shell, {
    cwd: spec.cwd, detached: true, stdio: ['ignore', out, out],
    env: commandEnv(process.env, value),
  });
  const terminate = () => {
    stoppedAt = Date.now();
    stop('SIGTERM');
    marks.signal(marks.marked(), 'SIGTERM');
    setTimeout(() => stop('SIGKILL'), GRACE).unref();
  };
  const timer = setTimeout(() => {
    timedOut = true;
    if (!spec.interrupt) {
      terminate();
      return;
    }
    interruptedAt = Date.now();
    stop('SIGINT');
    interrupting = setTimeout(terminate, GRACE);
  }, spec.limitMs);
  child.on('error', (error) => {
    clearTimeout(timer);
    report({ exit: null, signal: null, error: String(error.code || error.message),
      escaped: 0 });
  });
  child.on('exit', async (code, signal) => {
    clearTimeout(timer);
    clearTimeout(interrupting);
    if (interruptedAt !== null && stoppedAt === null) {
      while (running() && Date.now() < interruptedAt + GRACE) await sleep(POLL);
    }
    stop('SIGKILL');
    const ended = signal || signalOf(code);
    sweep().then((escaped) => report({ exit: ended ? null : code, signal: ended, error: null,
      escaped }));
  });
}

// lib/preflight-run.cjs marks the serve command with marker and commandEnv too.
if (require.main === module) main();

module.exports = { MARK, commandEnv, marker };
