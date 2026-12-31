// The run's cause: the criteria whose locked checks the check writer may write again in a run
// of write-acceptance-checks, though the criteria did not change. keptFiles and writable of
// types/acceptance-lock.cjs read them; a reworded criterion counts there by its hash. Tools
// record them in .reports/rewrites/<run>/<session>/<key>.json of the artifact folder, where run
// is QORY_RUN_ID and session the number in QORY_SESSION, or 0 with none, as
// .reports/end.json keys its records. qory numbers the sessions of each run from 1, and the
// artifact folder can outlive a run, so a record binds only its run and its session. The checks set
// both variables on the computer of a member (sessionEnv of lib/run-id.cjs of core). With no
// QORY_RUN_ID, the session is in no run of qory: no tool records a cause, and none counts. An
// agent can set either variable on its command, and so name the causes of another session of
// the artifact folder; lock still needs the check review of each changed check (unreviewed
// of types/acceptance-lock.cjs). The tool guard keeps the reports of that review, files of
// .step-reports/, which the key review reads too, to their reviewer, but not from a script
// that writes there (unpassed of lib/ledger.cjs). The keys:
// - input, at step begin of the step checks (lib/ledger.cjs, start): each criterion that an
//   open finding of open-findings.json names, which qory writes only beside the inputs.json of
//   --inputs (a finding of Verify, or of a review of Build), and each criterion that a
//   run_again point of the work item's newest verdict names, when that verdict is
//   changes-requested of the current stage (a go-back cause), as verbs/fixes.cjs of the core
//   checks reads it; and the criterion of each record of a change whose second option a
//   member picked, when the kind of the record has rechecks in change-kinds.json, such as "It
//   isn't met yet" of a criterion already met, while Build has not built the fix point that
//   analyze-feedback sorted the pick into, and each criterion that such an unbuilt fix point
//   names (feedbackCauses), where a point names one by its id, or by the file of its check in
//   the newest lock (namedIn), as each finding and run_again point above also does; and each
//   criterion whose check a lock changed that the run stored in a step checks that then
//   failed, so that the next round does that work again, though no criterion changed since
//   that lock (unfinished); and each criterion whose locked check is in one file with the check
//   of a criterion that is gone, whose test leaves that file (sharedCauses);
// - review: each criterion of a check that a blocking finding of the check review names
//   (reviewIds), at step end of the step checks (lib/ledger.cjs, finish), so that the writer
//   may write a kept check again;
// - lock: each criterion whose kept check proves nothing with the build plan's new command
//   (rerunKept of types/acceptance-lock.cjs);
// - run-locked-<n>: each criterion whose locked check did not fail with a failed test in the
//   n-th such call of run locked of the session (verbs/run.cjs), only in a session that
//   recorded its input causes: a session of the step checks, never one of Build, where a
//   green check is the goal. Each such call has its record, so that the path of the check
//   review changes with each one (reviewSha of lib/ledger.cjs).
// The record of input is written also with no criterion, so that it marks such a session.
// A later record of the same key adds its criteria: a cause stays for the session, also after
// the writer wrote the check again and a later run no longer names its criterion. The writer
// may keep the check of a cause as it is: the check review then judges why, and its report
// counts only for the session, its causes and its calls of run locked that did not fail
// (reviewSha of lib/ledger.cjs). The guards of the core checks deny an agent each write of
// .reports/**.json that they can read in its call, not one by a script that builds the path
// (hooks/reports-guard.cjs). qory writes open-findings.json read-only.
// shortcut: a criterion counts when a text of a finding or a point has its id outside double
// quotes, such as ac-4 or AC-4, or the path of its check; replace it when a finding or a point
// has the criterion as a member.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { spelled } = require('./kept-checks.cjs');

// SESSION is the form of QORY_SESSION, as verbs/end.cjs of the core checks reads it.
const SESSION = /^[1-9][0-9]{0,5}$/;
// The kinds of a record of a change of this module, for a call with no registry.
const OWN_KINDS = require('../change-kinds.json');

// The folder of the records, under the artifact folder.
const FOLDER = path.join('.reports', 'rewrites');
// The file of developerReport, under the artifact folder.
const REPORT_FILE = path.join('.notes', 'developer-report.md');
// A criterion id in a text.
const ID = /(?<![\w-])ac-[1-9][0-9]*(?![\w-])/gi;
// Words in double quotes, to the end of the text when the last quote has no pair. Straight and
// curly quotes pair only with their own kind, since the quoted words can have the other.
const QUOTED = /"[^"]*(?:"|$)|\u201c[^\u201d]*(?:\u201d|$)/g;
// The file of the open findings that qory writes to the run's inputs folder.
const OPEN = 'open-findings.json';

// The record of one call of run locked.
const CALL = /^run-locked-[1-9][0-9]*\.json$/;

// A run id that names a folder.
const RUN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

// numberOf returns QORY_SESSION of env, the number of the session in the run, or null when it is
// unset or not a whole number from 1 to 999999.
function numberOf(env) {
  const { QORY_SESSION: number } = env;
  return typeof number === 'string' && SESSION.test(number) ? number : null;
}

// folderOf returns the folder of the records of the run and the session of env under root, or
// null with no QORY_RUN_ID that names a folder.
function folderOf(root, env) {
  const { QORY_RUN_ID: run } = env || process.env;
  if (typeof run !== 'string' || !RUN.test(run)) return null;
  return path.join(root, FOLDER, run, numberOf(env || process.env) || '0');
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

// nameOf returns the name of the file of check, a check of a lock: its path as spelled returns
// it, after "<repository>: " for a check with a repository.
function nameOf(check) {
  const { path: file, repository } = spelled(check);
  return repository === undefined ? file : `${repository}: ${file}`;
}

// isFile reports whether file, the member file of a finding, is the file of check.
function isFile(file, check) {
  if (typeof file !== 'string') return false;
  const at = file.indexOf(': ');
  return nameOf(check) === nameOf(at < 0 ? { path: file }
    : { repository: file.slice(0, at), path: file.slice(at + 2) });
}

// namesFile reports whether text names the file of check with its whole path. A word before
// ": " is a repository only when repositories, a set of names in lower case, has it: in
// "Change this file: <path>" it is none.
function namesFile(text, check, repositories) {
  const { path: file, repository } = spelled(check);
  // A character of a longer path is not before or after the path. A full stop after it is
  // one only when the path goes on.
  const named = new RegExp('(?<![\\p{L}\\p{N}_./@+$~%=\\\\)\\]}-])' +
    '(?:([A-Za-z0-9._/-]+)`?:\\s*`?)?(?:\\./)?' +
    file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
    '(?![\\p{L}\\p{N}_/@+$~%=\\\\-]|\\.+[\\p{L}\\p{N}_])', 'gu');
  return [...text.matchAll(named)].map(([, before = '']) => before.toLowerCase())
    .some((name) => (repositories.has(name) ? name : undefined) === repository);
}

// WRONG is the text of a point of a locked check that is wrong, as wrongTexts of
// verbs/built.cjs writes it, with its reason.
const WRONG = /^(The check of AC-[1-9][0-9]*(?:, "[^"]*",)? is wrong): (.+)$/;

// NO_LOCK is what lockedChecks returns with no lock that counts.
const NO_LOCK = { checks: [], repositories: new Set() };

// namedIn returns the criteria that a point names, with texts, its texts, and file, its member
// file: each id of idsIn, and each criterion with a check of locked, of lockedChecks, in a file
// that a text names or that is file, since the tool guard lifts a file only when each of its
// checks may change. Words in double quotes count for nothing: they can be those of a
// comment, and a comment lifts no locked check. wordsOf of lib/feedback.cjs and
// agents/code-reviewer.md write such words in double quotes, with ' for each " in them.
function namedIn(texts, file, { checks, repositories } = NO_LOCK) {
  const words = texts.filter((one) => typeof one === 'string')
    .map((one) => one.replace(QUOTED, ' '));
  return idsIn([...words, ...checks.filter((check) => isFile(file, check) ||
    words.some((one) => namesFile(one, check, repositories))).map((check) => check.criterion)]);
}

// reviewIds returns the criteria that findings, the blocking findings of a valid report of the
// check review as reviewerFindings of the core checks returns them, name in text, the draft of
// the lock. A finding whose file is the file of a check of the draft (isFile) names each
// criterion with a check in that file, as in namedIn. Any other finding names the criteria of
// the draft whose ids its point and its proof have.
function reviewIds(findings, text) {
  let checks;
  try {
    checks = JSON.parse(text).checks.filter((one) => one && typeof one.criterion === 'string' &&
      typeof one.path === 'string');
  } catch {
    return [];
  }
  return [...new Set(findings.flatMap((one) => {
    const there = checks.filter((check) => isFile(one.file, check));
    const ids = idsIn([one.point, one.proof]);
    return (there.length ? there
      : checks.filter((check) => ids.includes(check.criterion.toLowerCase())))
      .map((check) => check.criterion.toLowerCase());
  }))].sort();
}

// isCause reports whether one, a finding as readOpen of the core checks returns it, can be a
// cause of the run: an open blocking one. A non-blocking finding is none: Build's developer may
// leave it. Neither is an answered one: it waits for the next review.
const isCause = (one) => one.state === 'open' && one.severity === 'blocking' && !one.answered;

// The factory takes the library of the core checks.
module.exports = (lib) => {
  const { isObject, writeJson } = lib;
  const { fetcher, fits } = require('./stored-locks.cjs')(lib);
  const starts = require('./start.cjs')(lib);

  // fixLine returns text as one "Fix first:" line, each run of white space as one space. The
  // print of a verb makes each line plain and cuts it (plainLine of the core checks).
  const fixLine = (text) => `Fix first: ${String(text).replace(/\s+/g, ' ').trim()}`;

  // pointLine returns the "Fix first:" line of text, the text of a run_again point. For a locked
  // check that is wrong, the reason is not in that line: it is a line "Why:" after it, which the
  // print does not cut (findingLines of the core checks).
  function pointLine(text) {
    const wrong = WRONG.exec(String(text).replace(/\s+/g, ' ').trim());
    return wrong ? { text: fixLine(`${wrong[1]}.`), whole: `Why: ${wrong[2]}` } : fixLine(text);
  }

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

  // records returns [name, criteria] of every record of the session of env in root; a record
  // that cannot be read has no criterion.
  function records(root, env) {
    const folder = folderOf(root, env);
    if (folder === null) return [];
    let names;
    try {
      names = fs.readdirSync(folder).filter((name) => name.endsWith('.json'));
    } catch {
      return [];
    }
    return names.map((name) => {
      try {
        const list = JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
        return [name, Array.isArray(list) ? idsIn(list) : []];
      } catch {
        return [name, []];
      }
    });
  }

  // causes returns the set of the criteria of every record of the session of env in root.
  const causes = (root, env) => new Set(records(root, env).flatMap(([, ids]) => ids));

  // recordReview records ids, the criteria of reviewIds, as causes of the session of env in
  // root, but those that are causes already: they would only change the path of the next report
  // of the check review (reviewSha of lib/ledger.cjs), which counts the records of each one.
  function recordReview(root, env, ids) {
    const known = causes(root, env);
    record(root, env, 'review', ids.filter((id) => !known.has(id)));
  }

  // recordCall records ids, the criteria whose locked checks did not fail with a failed test
  // in one call of run locked, as the next record run-locked-<n> of the session of env in
  // root. With no ids, it writes nothing.
  function recordCall(root, env, ids) {
    const before = records(root, env).filter(([name]) => CALL.test(name)).length;
    record(root, env, `run-locked-${before + 1}`, ids);
  }

  // calls returns, for each criterion, the number of records of the session of env in root
  // that have it: it grows with each record of recordCall that has the criterion.
  function calls(root, env) {
    const counts = new Map();
    for (const [, ids] of records(root, env)) {
      for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
    }
    return counts;
  }

  // openCauses returns { ids, line } for each cause (isCause) of the file beside
  // inputs that names a criterion in its point, problem, fix or file (namedIn, with locked): the
  // criteria, and a "Fix first:" line with its id, severity, source and point, in the order
  // of the file, at most MAX_FINDING_LINES of them, and one entry with the criteria of the
  // rest. The file is read with readOpen of the core checks and the finding kinds of the registry of io. It
  // returns [] only when no such file exists. It throws Missing, so that the verb exits 3,
  // for a file that cannot be read or that readOpen refuses: a cause that the run cannot
  // read is no reason to go on with none.
  function openCauses(io, inputs, locked) {
    if (typeof inputs !== 'string' || !inputs) return [];
    const file = path.join(path.dirname(path.resolve(inputs)), OPEN);
    const fix = 'End the run: it cannot read the open-findings.json that qory wrote.';
    let text;
    try {
      if (!fs.lstatSync(file).isFile()) throw new Error('it is not a regular file');
      text = fs.readFileSync(file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw new lib.Missing(`${fix}\n${lib.fullQuote(file)} cannot be read ` +
        `(${error.code || error.message}).`);
    }
    const data = lib.parseJson(text, OPEN);
    const found = lib.readOpen(data, OPEN, io.registry().finding_kinds, fix).findings
      .map((one, at) => ({ ...one, ids: namedIn([data.findings[at].point,
        data.findings[at].problem, data.findings[at].fix], data.findings[at].file, locked) }))
      .filter((one) => isCause(one) && one.ids.length);
    const shown = found.slice(0, lib.MAX_FINDING_LINES).map((one) => {
      const where = one.file ? `, ${one.file}${one.line ? `:${one.line}` : ''}` : '';
      return { ids: one.ids, line: fixLine(`${one.id} (${one.severity}, from ${one.from}` +
        `${one.disputed ? ', disputed' : ''}${where}): ${one.point}`) };
    });
    const rest = found.slice(shown.length);
    return rest.length ? [...shown, { ids: idsIn(rest.flatMap((one) => one.ids)),
      line: fixLine(`${rest.length} more findings in ${lib.fullQuote(file)}`) }] : shown;
  }

  // openIds returns the criteria of openCauses of io, inputs and locked.
  const openIds = (io, inputs, locked) => openCauses(io, inputs, locked)
    .flatMap((one) => one.ids);

  // pointCauses returns { ids, line } for each run_again point of the work item's newest
  // verdict, as newestVerdict of the core checks finds it, that names a criterion
  // (namedIn, with locked), when that verdict is changes-requested and index.json of root
  // lists its version with the stage id of the work item, else []: the criteria, and the
  // line of pointLine. It reads the work item only in a run, as inRun of the core checks
  // reports it, through the cache of lib/lock-cache.cjs of the core checks; io.spawn replaces
  // spawnSync, as for `fixes`. With every, it returns each run_again point, one that names no
  // criterion with no ids.
  function pointCauses(io, root, every = false, locked = NO_LOCK) {
    if (!lib.inRun(io)) return [];
    let item;
    let verdict;
    try {
      const qory = lib.qoryPath();
      ({ item } = lib.lockCache.workItem(io, 'step begin',
        () => lib.workItemShow(qory, io.env || process.env, io.spawn)));
      verdict = lib.newestVerdict(io, qory, () => root, item,
        (reason) => new lib.Missing(reason));
    } catch {
      return [];
    }
    if (!isObject(verdict) || verdict.verdict !== 'changes-requested' ||
        !Array.isArray(verdict.points)) {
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
      typeof one.text === 'string').map((one) => ({ ids: namedIn([one.text], null, locked),
      line: pointLine(one.text) })).filter((one) => every || one.ids.length);
  }

  // pointIds returns the criteria of pointCauses of io, root and locked.
  const pointIds = (io, root, locked) => pointCauses(io, root, false, locked)
    .flatMap((one) => one.ids);

  // storedList returns the objects of the list key of the newest version of type in context,
  // or [] with no version.
  function storedList(context, type, key) {
    const newest = context.newest(type, `${type}.json`);
    return newest ? lib.parseJson(newest.text, `${type} version ${newest.number}`, key)[key]
      .filter(isObject) : [];
  }

  // ledgerSteps returns the rows of the build ledger of root: those of the newest stored
  // version. After a step call of the session, index.json lists a version that the artifact
  // folder does not have yet: then the rows are those of .reports/build-ledger.json, which
  // that call wrote. With neither, it throws the Missing of the stored version.
  // shortcut: this read, causes and unfinished take the artifact folder as it is, with no pull
  // of their call but for the older lock of unfinished, which holds while resume writes the
  // ledger from its pull and no agent can write .reports/**.json; replace it when these reads
  // pull the build ledger themselves.
  function ledgerSteps(context, root) {
    try {
      return storedList(context, 'build-ledger', 'steps');
    } catch (error) {
      if (!(error instanceof lib.Missing)) throw error;
      try {
        const rows = JSON.parse(fs.readFileSync(path.join(root, '.reports',
          'build-ledger.json'), 'utf8')).steps;
        if (Array.isArray(rows)) return rows.filter(isObject);
      } catch {
        // No file of the session either.
      }
      throw error;
    }
  }

  // developerReport writes the report of the last failed row of implement-fast-track in the
  // build ledger to REPORT_FILE of root and returns its path. With no such row, or a row with no
  // report, it writes nothing and returns null. The ledger is one long line, which a tool of the
  // runtime can cut; the file has the line breaks of the report.
  function developerReport(context, root) {
    const row = ledgerSteps(context, root).findLast((one) =>
      one.workflow === 'implement-fast-track' && one.state === 'failed');
    if (!row || typeof row.report !== 'string' || !row.report.trim()) return null;
    const file = path.join(root, REPORT_FILE);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, row.report);
    } catch {
      throw new lib.Missing(`Make the artifact folder writable.\n${file} cannot be written.`);
    }
    return file;
  }

  // accepted reports whether a member accepted the escalation of row, a failed row of the
  // build ledger that is the newest one of its step (unfinished): of the notes of the
  // kind escalation of the work item of `qory work-item show`, for the stage of the run,
  // whose time is not before the end of the row, the first by its time has the resolution
  // "accepted". The note has no run, so the stage and the time tie it to the row: a work
  // item has one open escalation at a time, so the first one that a member resolved after
  // the row ended is the one of that step, and a later accept of an escalation of another
  // session of the stage ends nothing. A step that fails after the accept ends after it.
  // Outside a run, or with a work item that cannot be read, it reports false:
  // the checks stay causes.
  // shortcut: an escalation of another session that a member resolved between the end of
  // the row and the escalation of its step would take its place, which fails closed unless
  // that one was accepted; replace it when the note has the run of its escalation.
  function accepted(io, row) {
    const ended = Date.parse(row.ended_at);
    if (!lib.inRun(io) || Number.isNaN(ended)) return false;
    let item;
    try {
      ({ item } = lib.lockCache.workItem(io, 'step begin',
        () => lib.workItemShow(lib.qoryPath(), io.env || process.env, io.spawn)));
    } catch {
      return false;
    }
    const stage = isObject(item) && isObject(item.stage) ? item.stage.id : null;
    if (typeof stage !== 'string' || !Array.isArray(item.notes)) return false;
    const first = item.notes.filter((one) => isObject(one) && one.kind === 'escalation' &&
      one.stage_id === stage && Date.parse(one.at) >= ended)
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
    return Boolean(first) && first.resolution === 'accepted';
  }

  // newestLock returns { number, data } of the newest lock in context, or null with no lock, or
  // with one that does not count for its type (fits of lib/stored-locks.cjs).
  function newestLock(io, context) {
    const newest = context.newest('acceptance-lock', 'acceptance-lock.json');
    if (!newest) return null;
    const data = lib.parseJson(newest.text, `acceptance-lock version ${newest.number}`, 'checks');
    return fits(io, data) ? { number: newest.number, data } : null;
  }

  // lockedChecks returns { checks, repositories } for namedIn: the checks of data, the document
  // of the newest lock, or without it of the newest lock of root (newestLock), and the names,
  // in lower case, of the repositories of the checks and of the folders of the run. With no
  // lock that counts, it has none. A lock that cannot be read throws Missing.
  function lockedChecks(io, root, verb, data = null) {
    const lock = data === null ? newestLock(io, new lib.Context(root, 'check', io.home))
      : { data };
    if (!lock) return NO_LOCK;
    const checks = lock.data.checks.filter(isObject);
    return { checks, repositories: new Set([...checks.map((check) => spelled(check).repository),
      ...starts.homeFolders(io, verb).map((one) => one.name)]) };
  }

  // unfinished returns { ids, line } for the checks of a step checks that failed after the run
  // stored a lock, or []: the newest row checks of the build ledger of root that stands is
  // failed, and the newest lock, version number with the document data, is newer than the
  // lock that counts at the end of the newest done row checks: its member lock, which step
  // end writes also for a step that kept the lock, else the lock of its member pushed. ids has
  // the criterion of each check of that lock that the older lock does not have with the same
  // path and SHA-256, and of every check with no older lock, or when it cannot be read. The step
  // failed on work of the agents, such as a review finding left or a check that does not fail on
  // the start commit, and no criterion changed since the stored lock, so without this cause the
  // next round would end with nothing done. A failed row whose escalation a member accepted
  // (accepted) is no cause: the member took the checks as they are. With no number, it reads the
  // newest lock of root. A stored lock that does not count for its type (fits of
  // lib/stored-locks.cjs) is no lock: as the newest lock it gives no cause, and as the older lock
  // it is compared with nothing, so every check is a cause.
  function unfinished(io, root, number = null, data = null) {
    const context = new lib.Context(root, 'check', io.home);
    const steps = ledgerSteps(context, root);
    if (!steps.some((row) => row.id === 'checks' && row.state === 'failed')) return [];
    const rows = lib.standing(steps, starts.headsOf(io, 'step begin'))
      .filter((row) => row.id === 'checks');
    if (!rows.length || rows.at(-1).state !== 'failed' || accepted(io, rows.at(-1))) return [];
    const lock = number === null ? newestLock(io, context) : { number, data };
    if (!lock) return [];
    const done = Math.max(0, ...rows.filter((row) => row.state === 'done')
      .flatMap((row) => (Number.isInteger(row.lock) ? [row.lock]
        : (Array.isArray(row.pushed) ? row.pushed : []).filter((one) => isObject(one) &&
          one.type === 'acceptance-lock').map((one) => one.version))));
    if (!(lock.number > done)) return [];
    // With no older lock to compare with, every check is a cause.
    let before = [];
    if (done > 0) {
      try {
        // A plain pull fetches one version of the lock, so the older one is pulled by its
        // number.
        const name = 'acceptance-lock.json';
        const stored = path.join(root, 'acceptance-lock', 'main', `v${done}`, name);
        const older = JSON.parse(fs.readFileSync(fs.existsSync(stored) ? stored
          : fetcher(io, 'step begin')('acceptance-lock', done, name), 'utf8'));
        if (fits(io, older)) before = older.checks.filter(isObject);
      } catch {
        // The older lock cannot be read.
      }
    }
    const ids = idsIn(lock.data.checks.filter((check) => isObject(check) &&
      !before.some((old) => old.criterion === check.criterion && old.path === check.path &&
        old.repository === check.repository && old.sha256 === check.sha256))
      .map((check) => check.criterion));
    return ids.length ? [{ ids, line: unfinishedLine(lock.number) }] : [];
  }

  // unfinishedLine returns the "Fix first:" line of the causes of unfinished, for the newest
  // lock, version number.
  const unfinishedLine = (number) => fixLine('The step checks failed after the run stored ' +
    `acceptance-lock version ${number}: judge each of these checks again.`);

  // inputIds returns the input causes that step begin checks recorded for the session of env
  // in root (recordInput), or null when the session has no such record.
  function inputIds(root, env) {
    const folder = folderOf(root, env);
    if (folder === null) return null;
    try {
      const list = JSON.parse(fs.readFileSync(path.join(folder, 'input.json'), 'utf8'));
      return Array.isArray(list) ? idsIn(list) : null;
    } catch {
      return null;
    }
  }

  // unfinishedIds returns the criteria of unfinished of io and root.
  const unfinishedIds = (io, root) => unfinished(io, root).flatMap((one) => one.ids);

  // feedbackCauses returns { ids, line } for each fix point of the newest feedback of root that
  // Build has not built, as `feedback points` lists them, and that is about a check, in one of
  // two ways or both:
  // - its source is a member's answer that picks the second option of a record of a change
  //   about a criterion, when the kind of the record has rechecks: the member does not take
  //   the check as it is, such as "It isn't met yet" of a criterion already met. ids has the
  //   criterion of the record, its about.item;
  // - its change, the words of the run, names a criterion (namedIn, with locked). Its quote
  //   is never read: anyone can write a comment.
  // line is the "Fix first:" line of the point. The cause ends with the done row fix:<id> of
  // the point. A feedback or a build ledger that cannot be read throws Missing, so that verb
  // exits 3.
  function feedbackCauses(io, root, locked, verb = 'step begin') {
    const context = new lib.Context(root, 'check', io.home);
    const { points, sources } = lib.storedFeedback(context);
    let fixes = points.filter((point) => point.sort === 'fix');
    if (!fixes.length) return [];
    const done = new Set(lib.builtRows(ledgerSteps(context, root), starts.headsOf(io, verb))
      .map((step) => step.id));
    fixes = fixes.filter((point) => !done.has(`fix:${point.id}`));
    if (!fixes.length) return [];
    const questions = storedList(context, 'questions', 'questions');
    const answers = lib.questionsOf(sources, questions);
    const kinds = lib.changeKindsOf(io.plugin, OWN_KINDS);
    return fixes.flatMap((point) => {
      const answer = answers.get(point.source);
      const record = answer && questions.find((one) => one.id === answer.question);
      const kind = record && isObject(record.decision) &&
        kinds.find((one) => one.kind === record.decision.changed);
      const item = record && isObject(record.about) ? record.about.item : undefined;
      const picked = kind && kind.rechecks === true &&
        answer.option === lib.changeSecond(kind).title && idsIn([item]).includes(item);
      const ids = [...new Set([...(picked ? [item] : []),
        ...namedIn([point.change], null, locked)])];
      return ids.length ? [{ ids, line: fixLine(`${point.id}: ${point.change}`) }] : [];
    });
  }

  // sharedCauses returns { ids, line } for each file of checks, those of a lock, that has the
  // check of a criterion that text, the criteria of the target, no longer plans as Tests and
  // also one of a criterion that it does: the test of the first leaves the file, so the check of
  // the second, ids, changes with it.
  function sharedCauses(checks, text) {
    const live = new Set(lib.liveIn(text).filter((one) => one.check === 'Tests')
      .map((one) => one.id));
    return [...new Set(checks.map(nameOf))].flatMap((file) => {
      const here = [...new Set(checks.filter((one) => nameOf(one) === file)
        .map((one) => one.criterion))];
      const gone = here.filter((id) => !live.has(id));
      const ids = here.filter((id) => live.has(id));
      return gone.length && ids.length ? [{ ids,
        line: fixLine(`Remove only the test of ${gone.join(', ')} from ${file}.`) }] : [];
    });
  }

  // sharedIds returns the criteria of sharedCauses of the checks of locked, of lockedChecks, and
  // the criteria in root that count.
  function sharedIds(io, root, { checks }) {
    if (!checks.length) return [];
    const context = new lib.Context(root, 'check', io.home);
    const target = lib.criteriaTarget(context, 'the changes');
    const file = target === null ? null : lib.criteriaFile(context, target);
    return file === null ? []
      : sharedCauses(checks, lib.readFile(file, 'acceptance-criteria').replace(/\r\n?/g, '\n'))
        .flatMap((one) => one.ids);
  }

  // recordInput records the input causes of a step begin of the step checks, with io, the io
  // of the verb, in the artifact folder root, with inputs, the argument --inputs.
  function recordInput(io, root, inputs) {
    const locked = lockedChecks(io, root, 'step begin');
    record(root, io.env, 'input', [...openIds(io, inputs, locked),
      ...pointIds(io, root, locked), ...unfinishedIds(io, root), ...sharedIds(io, root, locked),
      ...feedbackCauses(io, root, locked).flatMap((one) => one.ids)], true);
  }

  // checking reports whether the session of env recorded its input causes in root: a session
  // of the step checks.
  const checking = (root, env) => {
    const folder = folderOf(root, env);
    return folder !== null && fs.existsSync(path.join(folder, 'input.json'));
  };

  return { accepted, record, causes, recordInput, checking, idsIn, openIds, pointIds, openCauses,
    isCause, isFile, nameOf, pointCauses, developerReport, feedbackCauses, lockedChecks, unfinished,
    sharedCauses, unfinishedLine, inputIds, sessionOf, numberOf, recordCall, recordReview,
    reviewIds, calls };
};
Object.assign(module.exports, { FOLDER });
