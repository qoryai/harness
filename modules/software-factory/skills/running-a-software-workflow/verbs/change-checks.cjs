// change-checks: waits until the checks of the change request ended on the commit of HEAD, and
// prints their result, for criteria-checker. It reads change_requests of `qory work-item show`
// with no cache, at most every READ_MS. A result counts for the working folder, or another folder
// of qory.change_requests, only when its checks.version is the folder's HEAD; another version,
// the state unknown, no such entry and a Qory Apiary that sends no list are all no result yet.
// - failed counts at once, and ends the wait for each folder.
// - passed counts when it is read again AGAIN_MS later with the same names, as a check can start
//   late, after the others passed.
// - A folder with no result in NONE_MS, and one whose checks did not end in TOTAL_MS, count as
//   that.
// One call ends within CALL_MS, before the limit of a shell call, and says whether to call again.
// STATE keeps the start of the wait and what was read, for the run and its commits, so a later
// call goes on from there. The names are data from outside: each is made plain, one with a key is
// not shown, and with more than SHOWN names of a folder, FULL has them all.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const git = require('../lib/git.cjs');
const { MARGIN_MS } = require('../lib/budget.cjs');
const { shellCallMax } = require('../lib/run-lists.cjs');
const secrets = require('../lib/secrets.cjs');

const VERB = 'change-checks';
const STATE = path.join('.reports', 'change-checks.json');
const FULL = path.join('.reports', 'change-checks.txt');
// The default limit of a shell call is 290 s (BASH_DEFAULT_TIMEOUT_MS of the settings of core).
const CALL_MS = 270000;
const READ_MS = 30000;
// The least time that a read of the work item gets.
const ROOM_MS = 30000;
const AGAIN_MS = 60000;
const NONE_MS = 5 * 60000;
const TOTAL_MS = 60 * 60000;
const SHOWN = 50;
// The most characters of a name in the contract.
const NAME = 300;

const TEXT = {
  passed: 'the checks of the change request ended, and none failed.',
  failed: 'a check of the change request failed.',
  none: 'the checks of the change request gave no result in 5 minutes.',
  late: 'the checks of the change request did not end in 60 minutes.',
};
// The line after the checks of a folder with failed.
const ONLY_FAILED = 'Only failed checks are listed, and not what failed in them.';
const CALL_AGAIN = `The checks of the change request have not ended. Call ${VERB} again.`;

module.exports = (lib) => {
  const { Missing, artifactFolder, cleanLine, cut, isObject, sha256, writeJson } = lib;
  const starts = require('../lib/start.cjs')(lib);

  // foldersOf returns { name, commit } of the working folder, whose name is null, and of each
  // other folder of the run.
  function foldersOf(io) {
    const top = git.top(Missing, io.cwd, io.env);
    return [{ name: null, commit: git.head(top, io.env) },
      ...starts.homeFolders(io, VERB).map(({ name, folder }) => ({ name,
        commit: git.head(starts.folderTop(io, top, folder), io.env) }))];
  }

  // stateOf returns the state in file when it is of the run and the commits of folders, else a
  // new one that starts at time: { run, begun, read, folders }, with read the time of the last
  // read, and each folder { name, commit, seen, names, since }: seen is whether it had a result,
  // and names and since are the hash of the names of passed and when it was first read.
  function stateOf(file, run, folders, time) {
    try {
      const old = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (old.run === run && old.folders.length === folders.length && folders.every((one, at) =>
        old.folders[at].name === one.name && old.folders[at].commit === one.commit)) return old;
    } catch {
      // No state yet, or one that cannot be read.
    }
    return { run, begun: time, read: null, folders: folders.map((one) => ({ ...one })) };
  }

  // readChecks returns change_requests of `work-item show`, [] with no such list, or null when
  // the read took longer than left ms.
  function readChecks(io, left) {
    const spawn = (program, args, options) => (io.spawn || childProcess.spawnSync)(program, args,
      { ...options, timeout: Math.min(options.timeout, Math.max(left, ROOM_MS)) });
    const { ran, item } = lib.workItemShow(lib.qoryPath(), io.env, spawn);
    if (ran.error && ran.error.code === 'ETIMEDOUT') return null;
    if (!isObject(item)) {
      throw new Missing(`Call ${VERB} again once, then use another source.\n\`qory work-item ` +
        `show\` printed no work item${ran.stderr ? `: ${lib.qoryOutput(ran)}` : '.'}`);
    }
    return Array.isArray(item.change_requests) ? item.change_requests : [];
  }

  // note records in one, a folder of the state, the checks that requests has for its commit at
  // time, and returns { state, items } once they count, else null.
  function note(one, requests, time) {
    const { state, items } = (requests.find((entry) => isObject(entry) &&
      isObject(entry.checks) && entry.checks.version === one.commit) || { checks: {} }).checks;
    const list = (Array.isArray(items) ? items : []).filter((item) => isObject(item) &&
      typeof item.name === 'string');
    if (['failed', 'running', 'passed'].includes(state)) one.seen = true;
    if (state === 'failed') return { state, items: list };
    if (state !== 'passed') {
      delete one.names;
      return null;
    }
    const names = sha256(JSON.stringify(list.map((item) => item.name).sort()));
    if (one.names !== names) Object.assign(one, { names, since: time });
    return time - one.since >= AGAIN_MS ? { state, items: list } : null;
  }

  // linesOf returns the lines of result, { state, items }, of one, a folder of the state. values
  // is as scanLine of lib/secrets.cjs takes it.
  function linesOf(one, { state, items = [] }, values) {
    const place = one.name === null ? 'Working folder' : `Folder ${one.name}`;
    return [`${place}, ${String(one.commit).slice(0, 8)}: ${TEXT[state]}`, ...items.map((item) => {
      const name = cut(cleanLine(item.name), NAME);
      const shown = state === 'failed' || item.state === 'passed' ? state : 'no_result';
      return `- ${shown}: ${secrets.scanLine(name, values) ? 'a name with a key' : name}`;
    })];
  }

  // print prints the lines of each of results, [one, result], with ONLY_FAILED after those of
  // failed, and writes them all to FULL below root when it leaves out some.
  function print(io, root, results) {
    const values = secrets.secretValues(io.env);
    const all = results.map(([one, result]) => ({ lines: linesOf(one, result, values),
      after: result.state === 'failed' ? [ONLY_FAILED] : [] }));
    const full = path.join(root, FULL);
    if (all.some(({ lines }) => lines.length > SHOWN + 1)) {
      try {
        fs.writeFileSync(full, `${all.flatMap(({ lines, after }) => [...lines, ...after])
          .join('\n')}\n`);
      } catch {
        throw new Missing(`Make the artifact folder writable.\n${full} cannot be written.`);
      }
    }
    io.out.write(`${all.flatMap(({ lines, after }) => [...lines.slice(0, SHOWN + 1), ...after,
      ...(lines.length > SHOWN + 1 ? [`Read all ${lines.length - 1} checks in ${full}.`] : [])])
      .join('\n')}\n`);
  }

  function run(io) {
    const id = starts.runId(io, VERB);
    if (!id) throw new Missing(`Run ${VERB} in a run that qory started.`);
    const now = io.now || Date.now;
    const pause = io.pause || lib.pause;
    const end = now() + Math.min(CALL_MS, shellCallMax(io.env) - MARGIN_MS);
    const root = artifactFolder(io);
    const file = path.join(root, STATE);
    const state = stateOf(file, id, foldersOf(io), now());
    for (;;) {
      const wait = state.read === null ? 0 : Math.min(state.read + READ_MS - now(), READ_MS);
      if (wait > 0) pause(wait);
      const requests = readChecks(io, end - now());
      const time = now();
      state.read = time;
      const results = state.folders.map((one) => {
        const got = requests && note(one, requests, time);
        if (got) return [one, got];
        if (!one.seen && time - state.begun >= NONE_MS) return [one, { state: 'none' }];
        return [one, time - state.begun >= TOTAL_MS ? { state: 'late' } : null];
      });
      writeJson(file, state);
      const counted = results.filter(([, result]) => result);
      if (counted.length === results.length ||
        counted.some(([, result]) => result.state === 'failed')) {
        print(io, root, counted);
        return 0;
      }
      if (now() + READ_MS + ROOM_MS > end) {
        io.out.write(`${CALL_AGAIN}\n`);
        return 0;
      }
    }
  }

  return {
    [VERB]: {
      usage: [VERB],
      args: (io, flag) => (flag === undefined ? null : `Give ${VERB} no argument.`),
      run,
    },
  };
};
