// The run's cause: the criteria whose locked checks the check writer may write again in a run
// of write-acceptance-checks, though the criteria did not change. keptFiles and writable of
// types/acceptance-lock.cjs read them; a reworded criterion counts there by its hash. Tools
// record them in .reports/rewrites/<run>/<session>/<key>.json of the artifact folder, where run
// is QORY_RUN_ID and session the number in QORY_SESSION, or 0 with none, as
// lib/due-questions.cjs keys its records. qory numbers the sessions of each run from 1, and the
// artifact folder can outlive a run, so a record binds only its run and its session. With no
// QORY_RUN_ID, the session is in no run of qory: no tool records a cause, and none counts. An
// agent can set either variable on its command, and so name the causes of another session of
// the artifact folder; lock still needs the check review of each changed check (unreviewed
// of types/acceptance-lock.cjs). The keys:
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
// A later record of the same key adds its criteria: a cause stays for the session, also after
// the writer wrote the check again and a later run no longer names its criterion. The writer
// may keep the check of a cause as it is: the check review then judges why, and its report
// counts only for the session and its causes (reviewSha of lib/ledger.cjs). An agent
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

// A run id that names a folder.
const RUN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

// folderOf returns the folder of the records of the run and the session of env under root, or
// null with no QORY_RUN_ID that names a folder.
function folderOf(root, env) {
  const { QORY_RUN_ID: run, QORY_SESSION: number } = env || process.env;
  if (typeof run !== 'string' || !RUN.test(run)) return null;
  return path.join(root, FOLDER, run, typeof number === 'string' && SESSION.test(number) ? number
    : '0');
}

// sessionOf returns "<run>/<session>" of env, the last two folders of folderOf, or null with no
// QORY_RUN_ID that names a folder.
function sessionOf(env) {
  const folder = folderOf('', env);
  return folder === null ? null : path.relative(FOLDER, folder).split(path.sep).join('/');
}

// idsIn returns the criterion ids that texts have, in lower case, each once.
const idsIn = (texts) => [...new Set(texts.filter((one) => typeof one === 'string')
  .flatMap((one) => one.match(ID) || []).map((one) => one.toLowerCase()))];

// The factory takes the library of the core checks.
module.exports = (lib) => {
  const { isObject, writeJson } = lib;

  // fixLine returns text as one "Fix first:" line, each run of white space as one space. The
  // print of a verb makes each line plain and cuts it (plainLine of the core checks).
  const fixLine = (text) => `Fix first: ${String(text).replace(/\s+/g, ' ').trim()}`;

  // record adds ids to the record of key in the artifact folder root for the session of env.
  // A record that cannot be read counts as empty; with no ids, record writes nothing, unless
  // always is set.
  function record(root, env, key, ids, always = false) {
    const folder = folderOf(root, env);
    if (folder === null || (!ids.length && !always)) return;
    const file = path.join(folder, `${key}.json`);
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
    if (folder === null) return new Set();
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

  // openCauses returns { ids, line } for each open finding of the file beside inputs that
  // names a criterion in its point, problem or fix: the criteria, and a "Fix first:" line as
  // `findings open` of the core checks prints it. It returns [] when there is no such file or
  // it cannot be read.
  function openCauses(inputs) {
    if (typeof inputs !== 'string' || !inputs) return [];
    try {
      const file = path.join(path.dirname(path.resolve(inputs)), OPEN);
      if (!fs.lstatSync(file).isFile()) return [];
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      const found = isObject(data) && Array.isArray(data.findings) ? data.findings : [];
      return found.filter(isObject).map((one) => {
        const from = isObject(one.source) && typeof one.source.name === 'string'
          ? `, from ${one.source.name}` : '';
        const where = typeof one.file === 'string' && one.file
          ? `, ${one.file}${Number.isInteger(one.line) ? `:${one.line}` : ''}` : '';
        const head = `${typeof one.id === 'string' ? one.id : 'finding'} (` +
          `${typeof one.severity === 'string' ? one.severity : 'open'}${from}${where})`;
        return { ids: idsIn([one.point, one.problem, one.fix]),
          line: fixLine(`${head}: ${typeof one.point === 'string' ? one.point : one.problem}`) };
      }).filter((one) => one.ids.length);
    } catch {
      return [];
    }
  }

  // openIds returns the criteria of openCauses of inputs.
  const openIds = (inputs) => openCauses(inputs).flatMap((one) => one.ids);

  // pointCauses returns { ids, line } for each run_again point of the work item's newest
  // verdict that names a criterion, when that verdict is changes-requested and index.json of
  // root lists its version with the stage id of the work item, else []: the criteria, and a
  // "Fix first:" line as `fixes` of the core checks prints it. It reads the work item only
  // inside the wall of a run, as walled of the core checks or io.walled reports it, through
  // the cache of lib/lock-cache.cjs of the core checks; io.spawn replaces spawnSync, as for
  // `fixes`.
  function pointCauses(io, root) {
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
    return verdict.points.filter((one) => isObject(one) && one.action === 'run_again' &&
      typeof one.text === 'string').map((one) => ({ ids: idsIn([one.text]),
      line: fixLine(one.text) })).filter((one) => one.ids.length);
  }

  // pointIds returns the criteria of pointCauses of io and root.
  const pointIds = (io, root) => pointCauses(io, root).flatMap((one) => one.ids);

  // recordInput records the input causes of a step begin of the step checks, with io, the io
  // of the verb, in the artifact folder root, with inputs, the argument --inputs.
  function recordInput(io, root, inputs) {
    record(root, io.env, 'input', [...openIds(inputs), ...pointIds(io, root)], true);
  }

  // checking reports whether the session of env recorded its input causes in root: a session
  // of the step checks.
  const checking = (root, env) => {
    const folder = folderOf(root, env);
    return folder !== null && fs.existsSync(path.join(folder, 'input.json'));
  };

  return { record, causes, recordInput, checking, idsIn, openIds, pointIds, openCauses,
    pointCauses, sessionOf };
};
Object.assign(module.exports, { FOLDER });
