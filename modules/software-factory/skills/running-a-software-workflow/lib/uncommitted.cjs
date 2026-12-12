// The registry member end: a session that writes commits cannot end while a checkout that it can
// write has a change that no commit contains. modules/software-factory/docs/check-runners.md lists
// the sessions and the changes that count, in "Uncommitted changes at the end of a session".
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('./git.cjs');
const { readQory } = require('./repository-settings.cjs');
const secrets = require('./secrets.cjs');

// The members of qory in inputs.json that mark a session that writes no commit: a review, a
// reviewer and a hook's agent.
const READERS = ['review', 'review_session', 'hook_session'];

// The workflows that write commits at every stage, whatever outputs the stage has.
const ANY_STAGE = ['resolve-conflicts', 'fix-failed-checks'];

// The most paths that a finding lists.
const MAX_PATHS = 20;

// The count of the end checks that found changes since a check passed, for the point. No agent
// writes a .json file in .reports of the artifact folder.
const COUNT = path.join('.reports', 'uncommitted.json');

module.exports = (lib) => {
  const { CONTROL_ALL, LINE, Missing, cut, isObject, plural } = lib;

  // The point of the escalation, with the count of the end checks that found changes.
  const UNCOMMITTED = ([tries]) => `Changes were left uncommitted ${plural(tries, 'time')}.`;

  const FIX = 'Commit these changes, then end the session: the suite and the review read only ' +
    'committed work.';

  // writes reports whether the session makes commits: its qory has none of READERS, and its
  // workflow is one of ANY_STAGE, or outputs, the entries of outputs.json beside the inputs
  // file, has the type pull-request.
  const writes = (qory, outputs) => isObject(qory) &&
    !READERS.some((name) => Object.hasOwn(qory, name)) &&
    ((isObject(qory.workflow) && ANY_STAGE.includes(qory.workflow.name)) ||
      outputs.some((one) => one.type === 'pull-request'));

  // merging reports whether qory's merge of the base is in progress in the checkout top: qory
  // commits it after the session, with every change. The commit of merge_start of one folder is
  // in no other checkout, so each merge_start of qory counts.
  const merging = (qory, top, env) => [qory,
    ...(Array.isArray(qory.change_requests) ? qory.change_requests : [])]
    .some((one) => isObject(one) && typeof one.merge_start === 'string' && git.inProgress(top,
      env, git.baseMerge(top, env, { start: one.merge_start, unfinished: [] })));

  // writable reports whether the session can write folder: qory mounts the checkout of a
  // review read-only.
  function writable(folder) {
    try {
      fs.accessSync(folder, fs.constants.W_OK);
      return true;
    } catch {
      return false;
    }
  }

  // left returns { top, files } of the checkout at folder: its top folder and its changed
  // paths, sorted, or null when git fails.
  function left(folder, env) {
    try {
      const work = git.checkout(Missing, { cwd: folder, env });
      const files = work.changed.filter((file) => !work.ignores.has(file)).sort();
      return { top: work.top, files };
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return null;
    }
  }

  // listed returns the line of files: at most MAX_PATHS paths, fewer when the line would pass
  // LINE characters, each plain and with no secret value of env, then the count.
  function listed(files, env) {
    const values = secrets.secretValues(env);
    const count = ` (${files.length} in all)`;
    const shown = [];
    const line = (list) => `Not committed: ${list.join(', ')}` +
      `${list.length < files.length ? ', …' : ''}${count}`;
    for (const file of files.slice(0, MAX_PATHS)) {
      const one = cut(secrets.shown(file, values).replace(CONTROL_ALL, ' '), 80);
      if (line([...shown, one]).length > LINE) break;
      shown.push(one);
    }
    return line(shown);
  }

  // tries returns the count of COUNT in root, 0 when it cannot be read.
  function tries(root) {
    try {
      const { count } = JSON.parse(fs.readFileSync(path.join(root, COUNT), 'utf8'));
      return Number.isInteger(count) && count > 0 ? count : 0;
    } catch {
      return 0;
    }
  }

  // save writes count to COUNT in root. A file that cannot be written keeps the count of this
  // check alone.
  function save(root, count) {
    try {
      lib.writeJson(path.join(root, COUNT), { count });
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
    }
  }

  // end returns the results of the check, as `checks.cjs end` lists them: { line, point,
  // item } for each checkout with changes. io is the io of end, with root, the artifact folder,
  // and failed, the count of the failed checks before this one.
  function end(io) {
    if (!io.inputs) return [];
    const got = readQory(io.cwd, io.inputs, io.env);
    const { outputs } = lib.readOutputs(path.resolve(io.cwd, io.inputs));
    if (got.problem || !writes(got.qory, outputs) || !Array.isArray(got.qory.start_commits)) {
      return [];
    }
    const found = [];
    const seen = new Set();
    for (const one of got.qory.start_commits) {
      if (!isObject(one) || typeof one.path !== 'string' || !path.isAbsolute(one.path)) continue;
      // A read target, read_only true, is no checkout to commit in. A read_only that is not
      // true or false is a fault of the inputs, and the checkout is checked as a write target.
      if (one.read_only === true) continue;
      if (!writable(one.path)) continue;
      // shortcut: a git call may take 120 s, with 5 or more per checkout, and end-gate.cjs stops
      // the whole check after 170 s, so that the session ends unchecked; set one time limit for
      // all the calls when a checkout needs longer.
      const work = left(one.path, io.env);
      if (!work || seen.has(work.top)) continue;
      seen.add(work.top);
      if (work.files.length && !merging(got.qory, work.top, io.env)) found.push(work.files);
    }
    // io.failed is 0 at the first check after one that passed, so the count starts again there.
    // The file is written when its count differs, so that no later check adds an old count.
    const before = tries(io.root);
    const count = Math.min(before, io.failed) + (found.length ? 1 : 0);
    if (count !== before) save(io.root, count);
    if (!found.length) return [];
    // shortcut: with two checkouts, the check reports two findings with the same fix, and no
    // line shows the checkout of a path; add its folder when a session writes two checkouts.
    return found.map((files) => ({ line: `${FIX}\n${listed(files, io.env)}`,
      point: UNCOMMITTED, item: count }));
  }

  return { end };
};
