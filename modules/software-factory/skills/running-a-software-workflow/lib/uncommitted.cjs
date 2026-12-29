// The registry member end: a session that writes commits cannot end while a checkout that it can
// write has a change that no commit contains. modules/software-factory/docs/check-runners.md lists
// the sessions and the changes that count, in "Uncommitted changes at the end of a session".
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('./git.cjs');
const { readQory } = require('./repository-settings.cjs');
const secrets = require('./secrets.cjs');
const { FOLDERS } = require('./start.cjs');

// The members of qory in inputs.json that mark a session that writes no commit: a review, a
// reviewer and a hook's agent.
const READERS = ['review', 'review_session', 'hook_session'];

// The most paths that a finding lists.
const MAX_PATHS = 20;

module.exports = (lib) => {
  const { CONTROL_ALL, LINE, Missing, cut, isObject } = lib;

  // The point of the escalation.
  const UNCOMMITTED = 'The run left changes uncommitted.';

  const FIX = 'Commit these changes, then end the session: qory pushes only committed work.';

  // writes reports whether the session makes commits: its qory has none of READERS, and its
  // workflow is one of anyStage, the workflows that the registry lists under
  // writes_in_any_stage, or outputs, the entries of outputs.json beside the inputs file, has
  // the type pull-request.
  const writes = (qory, outputs, anyStage) => isObject(qory) &&
    !READERS.some((name) => Object.hasOwn(qory, name)) &&
    ((isObject(qory.workflow) && anyStage.includes(qory.workflow.name)) ||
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
  // paths, sorted, with no untracked Result file of a check, or null when git fails.
  function left(folder, io) {
    try {
      const work = git.checkout(Missing, { cwd: folder, env: io.env });
      const [parent, name] = [path.dirname(folder), path.basename(folder)];
      const results = lib.resultFiles(io, work.top, parent.endsWith(`/${FOLDERS}`) ? name : '.');
      const files = lib.changesOf(work, null, [...results])
        .filter((file) => !work.ignores.has(file)).sort();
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

  // end returns the results of the check, as `checks.cjs end` lists them: { line, point } for
  // each checkout with changes. io is the io of end, with registry, the registry of the
  // checks.
  function end(io) {
    if (!io.inputs) return [];
    const got = readQory(io.cwd, io.inputs, io.env);
    const { outputs } = lib.readOutputs(path.resolve(io.cwd, io.inputs));
    const anyStage = typeof io.registry === 'function' &&
      Array.isArray(io.registry().writes_in_any_stage) ? io.registry().writes_in_any_stage : [];
    if (got.problem || !writes(got.qory, outputs, anyStage) ||
      !Array.isArray(got.qory.start_commits)) {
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
      // the whole check after CHECK_MS, which counts no git call, so that the session ends
      // unchecked; set one time limit for all the calls when a checkout needs longer.
      const work = left(one.path, io);
      if (!work || seen.has(work.top)) continue;
      seen.add(work.top);
      if (work.files.length && !merging(got.qory, work.top, io.env)) found.push(work.files);
    }
    if (!found.length) return [];
    // shortcut: with two checkouts, the check reports two findings with the same fix, and no
    // line shows the checkout of a path; add its folder when a session writes two checkouts.
    return found.map((files) => ({ line: `${FIX}\n${listed(files, io.env)}`,
      point: UNCOMMITTED }));
  }

  return { end };
};
