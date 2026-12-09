// The run's cause: the criteria whose locked checks the check writer may write again in a run
// of write-acceptance-checks, though the criteria did not change. keptFiles and writable of
// types/acceptance-lock.cjs read them; a reworded criterion counts there by its hash. Tools
// record them in .reports/rewrites/<session>/<key>.json of the artifact folder, where session
// is the number in QORY_SESSION, or 0 with none, as lib/due-questions.cjs keys its records:
// - input, at step begin of the step checks (lib/ledger.cjs, start): each criterion that an
//   open finding of open-findings.json names, which qory writes beside the inputs.json of
//   --inputs (a finding of Verify, or of a review of Build), and each criterion that a
//   run_again point of the work item's newest verdict names, when that verdict is
//   changes-requested of the current stage (a go-back cause), as verbs/fixes.cjs of the core
//   checks reads it;
// - lock: each criterion whose kept check proves nothing with the build plan's new command
//   (rerunKept of types/acceptance-lock.cjs);
// - run-locked: each criterion whose locked check did not fail with a failed test in a run
//   locked of the session (verbs/run.cjs), only in a session that recorded its input causes:
//   a session of the step checks, never one of Build, where a green check is the goal.
// The record of input is written also with no criterion, so that it marks such a session.
// A record binds only its session, and a later record of the same key adds its criteria: a
// cause stays for the session, also after the writer wrote the check again and a later run no
// longer names its criterion. An agent
// cannot write .reports/**.json (the tool guard of the core checks), and qory writes
// open-findings.json read-only.
// shortcut: a criterion counts when a text of a finding or a point has its id, such as ac-4 or
// AC-4; replace it when a finding or a point has the criterion as a member.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { SESSION } = require('./due-questions.cjs');

// The folder of the records, under the artifact folder.
const FOLDER = path.join('.reports', 'rewrites');
// A criterion id in a text.
const ID = /(?<![\w-])ac-[1-9][0-9]*(?![\w-])/gi;
// The file of the open findings that qory writes beside inputs.json.
const OPEN = 'open-findings.json';

// folderOf returns the folder of the records of the session of env under root.
function folderOf(root, env) {
  const number = (env || process.env).QORY_SESSION;
  return path.join(root, FOLDER, typeof number === 'string' && SESSION.test(number) ? number
    : '0');
}

// idsIn returns the criterion ids that texts have, in lower case, each once.
const idsIn = (texts) => [...new Set(texts.filter((one) => typeof one === 'string')
  .flatMap((one) => one.match(ID) || []).map((one) => one.toLowerCase()))];

// The factory takes the library of the core checks.
module.exports = (lib) => {
  const { isObject, writeJson } = lib;

  // record adds ids to the record of key in the artifact folder root for the session of env.
  // A record that cannot be read counts as empty; with no ids, record writes nothing, unless
  // always is set.
  function record(root, env, key, ids, always = false) {
    if (!ids.length && !always) return;
    const file = path.join(folderOf(root, env), `${key}.json`);
    let before = [];
    try {
      const list = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(list)) before = idsIn(list);
    } catch {
      // No record yet.
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeJson(file, [...new Set([...before, ...idsIn(ids)])].sort());
  }

  // causes returns the set of the criteria of every record of the session of env in root.
  function causes(root, env) {
    const folder = folderOf(root, env);
    let names;
    try {
      names = fs.readdirSync(folder).filter((name) => name.endsWith('.json'));
    } catch {
      return new Set();
    }
    return new Set(names.flatMap((name) => {
      try {
        const list = JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
        return Array.isArray(list) ? idsIn(list) : [];
      } catch {
        return [];
      }
    }));
  }

  // openIds returns the criteria that the open findings of the file beside inputs name, in
  // their point, problem or fix, or [] when there is no such file or it cannot be read.
  function openIds(inputs) {
    if (typeof inputs !== 'string' || !inputs) return [];
    try {
      const file = path.join(path.dirname(path.resolve(inputs)), OPEN);
      if (!fs.lstatSync(file).isFile()) return [];
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      const found = isObject(data) && Array.isArray(data.findings) ? data.findings : [];
      return idsIn(found.filter(isObject).flatMap((one) => [one.point, one.problem, one.fix]));
    } catch {
      return [];
    }
  }

  // pointIds returns the criteria that the run_again points of the work item's newest verdict
  // name, when that verdict is changes-requested and index.json of root lists its version with
  // the stage id of the work item, else []. It reads the work item only inside the wall of a
  // run, as walled of the core checks or io.walled reports it, through the cache of
  // lib/lock-cache.cjs of the core checks; io.spawn replaces spawnSync, as for `fixes`.
  function pointIds(io, root) {
    if (!(io.walled || lib.walled)()) return [];
    let item;
    try {
      ({ item } = lib.lockCache.workItem(io, 'step begin',
        () => lib.workItemShow(lib.qoryPath(), io.env || process.env, io.spawn)));
    } catch {
      return [];
    }
    const verdict = isObject(item) && isObject(item.verdict) ? item.verdict : null;
    if (!verdict || verdict.verdict !== 'changes-requested' || !Array.isArray(verdict.points)) {
      return [];
    }
    const stage = isObject(item.stage) ? item.stage.id : null;
    const version = isObject(verdict.version) ? verdict.version.id : null;
    let listed = false;
    try {
      const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
      listed = typeof stage === 'string' && typeof version === 'string' && index.artifacts
        .filter((one) => isObject(one) && one.type === 'verdict' && Array.isArray(one.versions))
        .flatMap((one) => one.versions)
        .some((one) => isObject(one) && one.id === version && one.stage_id === stage);
    } catch {
      return [];
    }
    if (!listed) return [];
    return idsIn(verdict.points.filter((one) => isObject(one) && one.action === 'run_again')
      .map((one) => one.text));
  }

  // recordInput records the input causes of a step begin of the step checks, with io, the io
  // of the verb, in the artifact folder root, with inputs, the argument --inputs.
  function recordInput(io, root, inputs) {
    record(root, io.env, 'input', [...openIds(inputs), ...pointIds(io, root)], true);
  }

  // checking reports whether the session of env recorded its input causes in root: a session
  // of the step checks.
  const checking = (root, env) => fs.existsSync(path.join(folderOf(root, env), 'input.json'));

  return { record, causes, recordInput, checking, idsIn };
};
Object.assign(module.exports, { FOLDER });
