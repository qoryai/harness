// The check of the type acceptance-lock: acceptance-lock.json, against
// schemas/acceptance-lock.schema.json, with the approval of the criteria in index.json, the
// locks in index.json and the acceptance criteria of the version that the lock has. A push
// also checks each command against the build plan, and each locked file against the clone of
// the pushed commit in the folder of push --clone.
'use strict';

const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

const git = require('../lib/git.cjs');
const { DEFAULTS, KEY: LIMITS, MOST, limits } = require('../lib/limits.cjs');
const repositorySettings = require('../lib/repository-settings.cjs');
const { FULL, FOLDERS, FOLDER_NAME } = require('../lib/start.cjs');
const { FILM_STEP, commandHighlight, stepCommand } = require('../verbs/film.cjs');

// The role whose agent writes the checks of a lock in change mode, and the agent of
// software-factory that fills it.
const WRITER_ROLE = 'check-writer';
const WRITER = 'acceptance-check-writer';
// PUSHED_BY is the workflow whose runs push the lock: pushed_by of the lock's before_session in
// stacks/software/qory-stack.yaml.
const PUSHED_BY = 'write-acceptance-checks';

module.exports = (lib) => {
  const {
    Context, Missing, approvedNumber, artifactFolder, byPerson, criteria, criteriaFile,
    criteriaTarget, criterionHash, criterionHashes, CRITERIA_HASHES, hashOf,
    inside, isObject, jsonFile, liveIn, linked, linkProblem, countedOf, lockReader,
    noCriteria, num, parseJson, plural, pullCriteria, quote, quoteBoth, readFile,
    short, timeOf,
    versionsOf,
  } = lib;
  // The run's cause: the criteria whose locked checks the writer may write again.
  const rewrites = require('../lib/rewrites.cjs')(lib);
  const { spelled, keeps, rewritten: rewrittenChecks } = require('../lib/kept-checks.cjs');
  const ledger = require('../lib/ledger.cjs')(lib);
  const { agentOf, homeOf } = require('../lib/roles.cjs')(lib);
  const starts = require('../lib/start.cjs')(lib);
  const { changeRefused } = require('../lib/change-commands.cjs')(lib);

  const FILE = 'acceptance-lock.json';
  const runner = require('../lib/runner.cjs')(lib);
  const readers = require('../lib/result-readers.cjs')(lib);
  const secondRuns = require('../lib/second-run.cjs')(lib);
  const branches = require('../lib/branch-commits.cjs')(lib);

  // The line for a lock in the store that index.json does not list, or a lock in index.json
  // that the store does not have: the time of that lock, or the criteria version that it
  // locks, is unknown, and the check uses no guessed value in its place.
  const PULL = 'Run `qory artifact pull`, then check the lock again.';

  // The line for every lock when index.json has no approved criteria version. A person's
  // upload adds to an approval and replaces none, so with no approval no upload opens a lock.
  const UNAPPROVED = 'Ask a member to approve the acceptance criteria, then lock the checks: no ' +
    'version is approved.';

  // The line for every lock while the acceptance criteria are withdrawn: a stage input takes
  // nothing of a withdrawn name, so no approval counts until a member approves them again.
  const WITHDRAWN = 'Ask a member to approve the criteria again, then lock the checks: the ' +
    'approval is withdrawn.';

  // The start of the line of rerunKept for a kept check that proves nothing with the build
  // plan's new command: the writer writes the check of the criterion that follows again.
  const REWRITE = 'Write the check of';

  // The start of the line of rerunKept for a kept check that did not run with the new
  // command: a fault of the setup, such as a time limit, which no writer fixes. The criterion
  // follows; the next line has the path, and the lines after it are the stop of the run.
  const SETUP = 'Fix the setup of the run of the check of';

  // The index is the run API's (docs/contract/run-api.md of Qory Apiary, "GET artifacts"): each
  // version has `at`, the time it was stored, and `writer`, of kind person for a person's
  // upload. A version is linked when it has a `decision`, the id of a person's note, and
  // `decision_at`, the time of that note. The approved criteria version opens a second lock
  // when a person stored it after the newest lock, or when it is linked to a note
  // that is newer than the newest lock and whose id has a kind that the lock knows:
  //   gd_, es_ and rc_ are free text, which the check cannot bind to a criterion; in a stage
  //   whose criteria are locked, the push check of the criteria let such a version change
  //   only the criteria that a member's words opened (lib/criteria-limit.cjs);
  //   an_ is the answer to a question, which the question rule binds to each criterion that
  //   the version changes or removes;
  //   any other kind is refused.
  // The lock's target is the approved version (criteriaTarget of lib/build.cjs). A version's
  // `note` never counts, because the run that stores a version writes the note.

  // time returns the milliseconds of an `at` of index.json, or NaN for none.
  const time = timeOf;

  // newestOf returns the lock of the highest number in locks, or null for none.
  const newestOf = (locks) => (locks.length
    ? locks.reduce((a, b) => (b.number > a.number ? b : a)) : null);

  // highestOf returns, of the locks whose file the check read, the lock of the highest
  // criteria version, or null for none.
  function highestOf(locks) {
    const known = locks.filter((one) => !Number.isNaN(one.criteria));
    return known.length ? known.reduce((a, b) => (b.criteria > a.criteria ? b : a)) : null;
  }

  // sameLock reports whether two texts of a lock have the same JSON value, so that the lock
  // pushed again with other white space or another order of members is the stored lock.
  function sameLock(one, other) {
    if (one.trim() === other.trim()) return true;
    try {
      return isDeepStrictEqual(JSON.parse(one), JSON.parse(other));
    } catch {
      return false;
    }
  }

  // storedLocks returns the number of each version folder of the lock in the store.
  function storedLocks(context) {
    let entries;
    try {
      entries = fs.readdirSync(path.join(context.store, 'acceptance-lock', 'main'),
        { withFileTypes: true });
    } catch {
      return [];
    }
    return entries.map((entry) => entry.isDirectory() && /^v([0-9]{1,9})$/.exec(entry.name))
      .filter(Boolean).map((match) => Number(match[1]));
  }

  // history returns `all`, the locks in index.json that count, each with its number, its
  // time and the criteria version that it locks, or NaN when no file of it is read; and
  // `locks`, the locks that the lock replaces. A lock that a cancelled run wrote
  // counts for nothing: the run API (docs/contract/run-api.md of Qory Apiary, "GET
  // artifacts") sets its `cancelled` to true. A withdrawal is no lock, and the locks before it
  // still count, also while acceptance-lock is withdrawn: a lock protects approved checks, so
  // a withdrawal never opens a second lock of the same approval. A lock with the
  // JSON value of the newest lock that counts is that lock, and replaces only the locks before
  // it. A check and a push read the file of the newest lock that counts alone, as a plain
  // `qory artifact pull` and the store of a push have one version. That lock has the highest
  // criteria version of all locks, because each lock before it passed this check, and the
  // kept checks are those of that lock. A check whose store lacks it exits 3 with its pull by
  // its number, never as a work item with no lock. The store of a push has it when the push
  // folder of qory has the newest version that no cancelled run wrote; with an older qory,
  // whose push folder has the newest version by number, it has the newest lock by number,
  // cancelled or not. When a newer lock of a cancelled run is the one in the store, the
  // criteria version of the newest lock that counts is NaN, and facts opens no lock by the
  // approval beside it.
  function history(context, text) {
    const listed = versionsOf(context.index, 'acceptance-lock');
    const numbers = new Set(listed.map((one) => one.number));
    const stored = storedLocks(context);
    if (stored.some((number) => !numbers.has(number))) throw new Missing(PULL);
    // The lock that the push store of an older qory has: the newest by number.
    const mounted = listed.length ? Math.max(...numbers) : null;
    const live = listed.filter((one) => one.cancelled !== true && one.withdrawn !== true);
    const newest = live.length ? Math.max(...live.map((one) => one.number)) : null;
    const pushed = text.replace(/\r\n?/g, '\n');
    // While the lock is withdrawn, qory mounts the lock before the withdrawal in a push
    // store, and a pull with no --version fetches none: that lock, when the store still lacks
    // it, gets the line of lacksBefore, and a push never reads the newest lock as NaN. Any
    // other check or end --offline that lacks the newest lock gets its pull by its number,
    // because a plain pull can fetch another version; a push has no pull to give.
    const withdrawn = context.withdrawn('acceptance-lock');
    const lacking = () => {
      if (withdrawn) return context.lacksBefore('acceptance-lock', newest);
      if (context.mode === 'push') return new Missing(PULL);
      return new Missing(`Run \`qory artifact pull acceptance-lock --version ${newest}\`, ` +
        `then ${context.offline ? 'end' : 'check the lock'} again.`);
    };
    if (withdrawn && context.mode === 'push' && newest !== null && !stored.includes(newest)) {
      throw lacking();
    }
    let same = false;
    const all = live.map((one) => {
      const lock = { number: one.number, at: one.at, time: time(one.at), criteria: NaN,
        doc: null };
      // The store must have the newest lock that counts. Only the push store of an older qory
      // may lack it, when a newer lock of a cancelled run exists.
      if (one.number !== newest || (context.mode === 'push' && one.number !== mounted &&
        !stored.includes(newest))) {
        return lock;
      }
      const file = path.join(context.store, 'acceptance-lock', 'main', `v${one.number}`, FILE);
      if (!stored.includes(one.number) || !fs.existsSync(file)) throw lacking();
      const lockText = readFile(file, `acceptance-lock version ${one.number}`)
        .replace(/\r\n?/g, '\n');
      if (sameLock(lockText, pushed)) same = true;
      const doc = parseJson(lockText, `acceptance-lock version ${one.number}`);
      if (isObject(doc.criteria) && Number.isInteger(doc.criteria.version)) {
        lock.criteria = doc.criteria.version;
      }
      lock.doc = doc;
      return lock;
    });
    // A newest lock that the schema of the type refuses counts as no lock (lockCounts of
    // lib/build.cjs), so the draft is a first lock: it keeps no check, and it needs its review.
    const top = all.find((one) => one.number === newest);
    if (top && top.doc !== null && !lib.lockCounts(top.doc)) {
      return { all: [], same: false, locks: [] };
    }
    return { all, same, locks: all.filter((one) => !(same && one.number === newest)) };
  }

  // facts returns what every finding of the lock uses, for an approved criteria version.
  // `target` is the criteria version of criteriaTarget, the one that counts: the version
  // that Qory Apiary serves as approved. A new lock
  // passes only at the target, so the fix of a finding is a lock of the target, and only when
  // a lock of the target can pass (`reachable`). `same` is true when the lock is the newest
  // lock pushed again.
  function facts(context, all, locks, approved, target, same) {
    const criteria = countedOf(context, 'acceptance-criteria');
    const entry = (number) => criteria.find((one) => one.number === number);

    // latest returns the time of the newest lock of list: a lock time that does not parse is
    // later than any other.
    const latest = (list) => {
      const times = list.map((one) => one.time);
      return times.some(Number.isNaN) ? Infinity : Math.max(...times);
    };

    // linkedWhy returns null when version, linked to a note, opens a lock beside the locks of
    // list, else the reason that it does not. A new lock follows every lock, so the reason
    // compares the version with the newest lock of list.
    function linkedWhy(version, list) {
      return linkProblem(context, version, newestOf(list), latest(list));
    }

    // why returns null when a person stored criteria version number after every lock of
    // list, or a note links it and opens a lock; else the reason that a note does not open
    // it, or '' when no note links the version. An upload with no `at` that parses as a time
    // is newer than no lock, and a lock time that does not parse is later than any other.
    function why(number, list) {
      const version = entry(number);
      if (!version) return '';
      if (byPerson(version) && (!list.length || time(version.at) > latest(list))) return null;
      return linked(version) ? linkedWhy(version, list) : '';
    }
    const fresh = (number, list) => why(number, list) === null;

    // opens reports whether a new lock of criteria version number, the target, passes the
    // approval beside the locks of list: never below a lock of list, and either at or below
    // the approval, or stored by a person, or linked to a note, after every lock of list, or
    // locked by the newest lock of list. A lock of a version that a lock of list locks already
    // passes: the run locks its checks again by itself, and keptFiles holds each check of a
    // criterion that did not change to the newest lock, unless the run's cause names the
    // criterion. When the check does not read the newest lock of list, any version may be
    // locked, so only a person's upload or a free-text note opens a lock.
    const opens = (number, list) => {
      if (!entry(number)) return false;
      const highest = highestOf(list);
      if (highest && number < highest.criteria) return false;
      const last = newestOf(list);
      const unread = last !== null && Number.isNaN(last.criteria);
      return (number <= approved && !unread) || fresh(number, list) ||
        (last !== null && last.criteria === number);
    };

    // A lock of the target passes when a new lock of it passes beside every lock in
    // index.json, or when the newest lock locks the target and is pushed again.
    const newest = newestOf(all);
    const reachable = opens(target, all) || (newest !== null && newest.criteria === target);

    return { locks, approved, criteria, target, entry, opens, newest, reachable, same,
      why: () => why(target, all) };
  }

  // ask returns the findings for data, a lock of version, or of the target when version is
  // null, when no lock of the target passes:
  // - A push whose store lacks the newest lock gets a fault for the person who runs Qory.
  // - When the newest lock locks another version, and a note links the target that opens no
  //   lock, or no note gives a reason and a criterion of the target differs from the one that
  //   the newest lock locks (criteriaMoved), no lock of the target opens and the newest lock
  //   locks other criteria: the finding is a line for a member, with the reason of the note,
  //   if any. No session and no agent fixes it.
  // - Else the criteria are the ones that the newest lock locks. A draft that keeps each check
  //   of the newest lock (sameChecks) gets a line for the session to keep that lock; any other
  //   draft a line to lock the criteria version of the newest lock again, as
  //   the run locks its checks again by itself, or, when it has that version already, a line
  //   to restore the checks of the newest lock.
  // A lock of the target, also of a version that the newest lock locks, opens (opens), so ask
  // is not called for it.
  // acceptanceLock calls it only when a lock counts: with none, a lock of the target opens,
  // because the target is the approved version, or a version that is fresh beside no lock, so
  // a lock at the target passes and any other lock is reachable.
  function ask(context, state, data, version) {
    const { newest } = state;
    if (!isObject(newest.doc)) {
      return ['Push again; if it fails again, tell the person who runs Qory.\nQory lacks ' +
        `acceptance-lock version ${num(newest.number)}, so the push cannot tell which checks ` +
        'are locked.'];
    }
    const same = newest.criteria === version;
    const why = same ? '' : state.why();
    if (!same && (why || criteriaMoved(context, newest, state.target, data))) {
      return [`Report to a member: no lock opens for criteria version ${num(state.target)}.\n` +
        (why || `acceptance-lock version ${num(newest.number)} locks version ` +
          `${num(newest.criteria)}, and a criterion of version ${num(state.target)} differs.`)];
    }
    if (!sameChecks(newest.doc, data)) {
      const shown = num(version === null ? state.target : version);
      if (same) {
        return [`Restore the checks of acceptance-lock version ${num(newest.number)}, then ` +
          `lock again.\nVersion ${shown} opens no new lock, so the lock keeps what ` +
          `acceptance-lock version ${num(newest.number)} locks.`];
      }
      return [`Set /criteria/version of ${FILE} to ${num(newest.criteria)}, then lock again.\n` +
        `acceptance-lock version ${num(newest.number)} locks version ${num(newest.criteria)}, ` +
        `whose criteria are the same, and version ${shown} opens no new lock.`];
    }
    return [`Keep acceptance-lock version ${num(newest.number)}: it locks these checks already.` +
      '\nThe new lock changes no check, so push nothing more.'];
  }

  // sameChecks reports whether data, a draft, has each check of last, the newest lock, as keeps
  // compares them, and no other.
  function sameChecks(last, data) {
    const list = (doc) => (Array.isArray(doc.checks) ? doc.checks.filter(isObject) : []);
    const left = list(last);
    const now = list(data);
    return now.length === left.length && now.every((check) => {
      const at = left.findIndex((one) => one.criterion === check.criterion && keeps(one, check));
      return at >= 0 && left.splice(at, 1);
    });
  }

  // criteriaMoved reports whether a criterion of criteria version target, or of data when the
  // store lacks that version, differs from the criteria that newest, the newest lock, records:
  // a reworded criterion is a change, also with the same check.
  function criteriaMoved(context, newest, target, data) {
    const file = criteriaFile(context, target);
    const now = file !== null ? criterionHashes(readFile(file, `acceptance-criteria version ` +
      `${num(target)}`).replace(/\r\n?/g, '\n')) : isObject(data.criteria) && data.criteria.sha256;
    const was = isObject(newest.doc.criteria) ? newest.doc.criteria.sha256 : null;
    if (!isObject(now) || !isObject(was)) return true;
    const ids = new Set([...Object.keys(now), ...Object.keys(was)]);
    return [...ids].some((id) => now[id] !== was[id]);
  }

  // rowLine returns the line for the session for check when its command or its format is not
  // that of got, its targeted row as checkRow of lib/plan.cjs returns it, else null.
  function rowLine(check, got) {
    const shown = short(check.path, 60);
    if (check.command !== got.command) return commandLine(check, got.command, shown);
    if (check.format === got.row.format) return null;
    return formatLine(check, got.row.format || 'none', shown);
  }

  // commandLine and formatLine return the line of commands, in a push or a self-relock, for
  // check, whose command is not command, or whose format is not format, those of its targeted
  // row; shown is its path for the line.
  function commandLine(check, command, shown) {
    const [want, has] = quoteBoth(command, check.command);
    return `Set the command of the check of ${check.criterion} to the command on the next ` +
      `line, then lock again.\nThe command for ${shown} is ${want}, and ${FILE} has ${has}.`;
  }
  function formatLine(check, want, shown) {
    return `Set the format of the check of ${check.criterion} to ${want}, then lock again.\n` +
      `The targeted row of ${shown} has the Result format ${want}, and ${FILE} has ` +
      `${short(String(check.format ?? 'none'), 30)}.`;
  }

  // targetWords returns the sentence on the target: it is the approved version.
  function targetWords(state) {
    return `Version ${num(state.target)} is the approved version of the acceptance criteria.`;
  }

  // acceptanceLock adds one finding for a lock that fails the approval. With no approved
  // criteria version, every lock gets UNAPPROVED. A lock passes on to the check of Tests only
  // when it is the newest lock pushed again, with the same JSON value, or a new lock of the
  // target that opens beside every lock in index.json. Every other lock gets one finding: the
  // fix to set the target, only when a lock of the target can pass, else the line of ask. A
  // new lock of the version that the newest lock locks passes on only when selfRelock finds
  // nothing. A check and a push take the same branch: both use the target, whatever newer
  // version index.json lists, and both compare a new lock with the newest lock.
  function acceptanceLock(run, files) {
    const { context } = run;
    context.requireIndex('acceptance-lock');
    run.did('approval');
    // The next steps read index.json, the store and the text of the lock, not its parsed
    // value, so they run before the schema check. Two criteria versions of one number, and a
    // lock that index.json and the store do not both have, exit 3 with the line to pull;
    // else, with no approved criteria version, UNAPPROVED is the one finding.
    const target = criteriaTarget(context, 'the lock');
    const { all, same, locks } = history(context, files.get(FILE));
    const approved = approvedNumber(context, 'acceptance-criteria');
    if (approved === null) {
      run.find(context.withdrawn('acceptance-criteria') ? WITHDRAWN : UNAPPROVED);
      return;
    }
    const data = jsonFile(run, 'acceptance-lock', FILE, files.get(FILE));
    if (!data) return;
    readable(run, data);
    if (context.mode === 'push') {
      commands(run, data);
      cloned(run, data);
    }
    const state = facts(context, all, locks, approved, target, same);
    const { entry, opens, reachable, newest } = state;
    const { version } = data.criteria;
    if (same || (version === target && opens(target, locks))) {
      const again = !same && newest !== null && newest.criteria === version;
      if (!again || selfRelock(run, data, state)) tests(run, data, state);
      return;
    }
    const highest = highestOf(locks);
    const listed = Boolean(entry(version));
    const older = listed && highest !== null && version < highest.criteria;
    if (version === target || !reachable) {
      for (const finding of ask(context, state, data, version)) run.find(finding);
    } else if (!listed) {
      const cancelled = versionsOf(context.index, 'acceptance-criteria')
        .some((one) => one.number === version && one.cancelled === true);
      run.find(`Set /criteria/version of ${FILE} to ${num(target)}.\n${targetWords(state)}\n` +
        `${cancelled ? 'A cancelled run wrote' : 'index.json does not list'} version ` +
        `${num(version)}.`);
    } else if (older) {
      run.find(`Lock version ${num(target)} of the acceptance criteria.\nacceptance-lock ` +
        `version ${num(highest.number)} locks version ${num(highest.criteria)}, and ${FILE} ` +
        `has the older version ${num(version)}.`);
    } else if (version < target) {
      // A version below the target: a run's version, or a person's upload that a newer
      // version or the approval replaces.
      run.find(`Set /criteria/version of ${FILE} to ${num(target)}.\n${targetWords(state)}\n` +
        `${FILE} has the older version ${num(version)}.`);
    } else {
      // A version above the target, which Qory Apiary does not serve as approved.
      run.find(`Set /criteria/version of ${FILE} to ${num(target)}.\n${targetWords(state)}\n` +
        `Version ${num(version)} is not approved.`);
    }
  }

  // readable finds each check of data, a lock that passes its schema, whose format no
  // composed module reads: run locked and Verify judge its result by the reader of its format.
  function readable(run, data) {
    const { formats, readerOf } = readers.readersOf(run.context.plugin);
    for (const check of data.checks.filter((one) => !readerOf(one.format))) {
      run.find(readers.noReader(`Set the format of the check of ${check.criterion} in ${FILE} ` +
        'to', quote(check.format), formats));
    }
  }

  // tableOf returns { version, commands, text } of plan, a build plan as Context.newest returns
  // it, { number, text }, or as planAt returns it: what checkRow of lib/plan.cjs reads, and the
  // text that rowOf reads the commands of another folder from.
  const tableOf = (plan) => ({ version: plan.version === undefined ? plan.number : plan.version,
    commands: plan.commands || lib.commandsOf(plan.text), text: plan.text, fast: plan.fast });

  // rowOf returns checkRow of lib/plan.cjs for check with table, as tableOf returns it, whose
  // file lies in folder, below the working folder, as lockedFiles gives it: with the targeted
  // rows of ## Commands in <name> for the folder of the change request <name>, else with
  // those of ## Commands.
  function rowOf(table, check, folder = '') {
    if (!folder.startsWith(`${FOLDERS}/`)) return lib.checkRow(table, check);
    return lib.checkRow({ version: table.version, fast: table.fast,
      commands: lib.commandsOf(String(table.text), undefined, folder.slice(FOLDERS.length + 1)) },
    check);
  }

  // checkFolders returns a Map from each check of data to the folder of its file, as
  // lockedFiles gives it with env, verb, io and qory; with no list of checks it is empty.
  function checkFolders(data, env, verb, io, qory) {
    return new Map((lockedFiles(data, env, verb, io, qory) || [])
      .map((one) => [one.entry, one.folder]));
  }

  // folderProblems returns the fix and the cause of each check of checks that is at another
  // path of one folder of one repository than a check of another criterion before it, where
  // the targeted row of both in table has {folder}: the step of each check runs every test of
  // that folder, so each would run the other's tests. The cause names both paths. Two checks
  // in one test file are no problem, as with {path}. folders has the folder of the file of
  // each check, as checkFolders returns them, whose commands rowOf reads.
  function folderProblems(table, checks, folders = new Map()) {
    const seen = new Map();
    const found = [];
    for (const check of checks.filter((one) => isObject(one) && typeof one.path === 'string')) {
      const { row } = rowOf(table, check, folders.get(check));
      if (!row || !row.command || !lib.placeholders(row.command).includes('{folder}')) continue;
      const folder = folderOf(check.path);
      const key = JSON.stringify([check.repository === undefined ? null : check.repository,
        row.row, folder]);
      const before = seen.get(key) || [];
      const other = before.find((one) => one.criterion !== check.criterion &&
        one.path !== check.path);
      if (other) {
        found.push(['Put both checks in one test file, or in separate folders.',
          `${short(other.path, 40)} of ${other.criterion} and ${short(check.path, 40)} of ` +
          `${check.criterion} are both in ${short(folder, 40)}, and the command of their ` +
          'targeted row runs every test in it.']);
      }
      seen.set(key, [...before, check]);
    }
    return found;
  }

  // sameManifest reports whether step_manifest of data is the one that lock records for
  // data with plan, the build plan of the relock (manifestOf): the Result file of the
  // targeted row of each check and the Files cells of plan, with the minutes and the bases of
  // further repositories that the manifest has, which come from the run and which lock
  // --verify holds to their rules, as verifyManifest reads them. With no manifest in data and
  // none in doc, the newest lock, it is true; with one of them only, a check with no row or
  // whose row has no Result file, or a manifest without a step, it is false. install is the
  // one of installsOf, with the install command of the inputs of context (installOf) and the
  // full-suite limit of its settings (relockSettings), and those of the entry of each folder of
  // a change request in the inputs of context (folderSettings); for inputs or settings that
  // cannot be read it returns that Missing, whose fix the check gives. In a push check and end
  // --offline, install is the one of data when acceptedInstall accepts it. start is the app of
  // the plan's serve row (startOf), with the minutes of the manifest when they are from 1 to
  // the full-suite limit, and with it a manifest with a step film gets filmed. env is the
  // environment of the call, and top the working folder.
  function sameManifest(data, doc, plan, context) {
    const { env } = context;
    const top = context.workingFolder || process.cwd();
    const has = data.step_manifest;
    if (has === undefined && doc.step_manifest === undefined) return true;
    if (!plan || !isObject(has) || !Array.isArray(has.steps) || !isObject(has.steps[0]) ||
      !isObject(has.put_back) || !Array.isArray(has.put_back.base)) {
      return false;
    }
    const { homes, names } = homesOf(data, env, 'lock', null, inputsQory(context));
    let inputs;
    try {
      inputs = planInputs(plan.fast ? plan : { commands: lib.commandsOf(plan.text),
        deliverables: lib.deliverablesOf(plan.text), text: plan.text }, plan.number, data,
      fs.realpathSync(top),
      homes, names);
    } catch (error) {
      if (error instanceof Missing || error.code === 'ENOENT') return false;
      throw error;
    }
    const bases = new Map(has.put_back.base.filter((one) => isObject(one) &&
      one.repository !== undefined).map((one) => [one.repository, one.commit]));
    const wanted = manifestOf(data, { ...inputs, minutes: stepMinutes(data, has.steps, names),
      homes, bases, names });
    // A push and end --offline run outside a checkout, where resolverOf cannot read the commit,
    // so they take the image resolver of the manifest when a module has it.
    const { minutes, resolve } = isObject(has.start) ? has.start : {};
    let app;
    try {
      const limit = relockSettings(context);
      app = startOf(plan.fast ? plan.commands : lib.commandsOf(plan.text),
        plan.fast ? plan.address : lib.planAddress(plan.text).url,
        appInstall(context.inputs, top, env), limit, context.mode !== 'check' || context.offline
          ? () => lib.moduleRows(context.plugin, lib.APP_IMAGES_FILE)
            .map((one) => one.rows.command).find((one) => one === resolve)
          : resolverOf(context.plugin, top, data.commit, env));
      if (app && Number.isInteger(minutes) && minutes >= 1 && minutes <= limit.minutes) {
        app.minutes = minutes;
      }
    } catch (error) {
      if (error instanceof Missing) return error;
      throw error;
    }
    const film = filmStep(has);
    const withStart = (manifest) => (!app ? manifest : film
      ? { ...manifest, start: app, ...filmed(manifest, film.minutes,
        commandHighlight(film.command)) }
      : { ...manifest, start: app });
    if (context.mode !== 'check' || context.offline) {
      const accepted = acceptedInstall(has.install, wanted.put_back.base, context,
        isObject(doc.step_manifest) ? doc.step_manifest.install : undefined, homes);
      if (accepted !== true) return accepted;
      if (has.install !== undefined) wanted.install = has.install;
      return isDeepStrictEqual(has, withStart(wanted));
    }
    try {
      const { minutes } = relockSettings(context);
      const real = fs.realpathSync(top);
      const install = installsOf(wanted.put_back.base, { homes, minutes,
        install: installOf(context.inputs, real, env),
        folders: folderSettings(context.inputs, real, env) });
      if (install.length) wanted.install = install;
    } catch (error) {
      if (error instanceof Missing) return error;
      throw error;
    }
    return isDeepStrictEqual(has, withStart(wanted));
  }

  // relockSettings returns { minutes, targeted }: the full-suite limit of the object
  // software-factory of the extensions of context, the minutes of each install, and its
  // targeted-check limit. Limits of another form exit 3 with the fix.
  function relockSettings(context) {
    const got = context.extensions()['software-factory'];
    const settings = got === undefined ? {} : got;
    const findings = repositorySettings.check(settings, [LIMITS]);
    if (findings.length) throw new Missing(findings[0], findings.slice(1), true);
    const limit = { ...DEFAULTS, ...(isObject(settings[LIMITS]) ? settings[LIMITS] : {}) };
    return { minutes: limit.full_suite, targeted: limit.targeted_checks };
  }

  // acceptedInstall reports whether install, the member install of the step manifest of a
  // relock, holds only the commands that the inputs of context give: at most one entry for
  // each repository of base, for the run's repository with its install command (installOf),
  // and minutes from 1 to the full-suite limit of the settings of context. A repository whose
  // folder in homes is that of a change request takes the install command and the full-suite
  // limit of its entry instead (folderSettings), as installsOf does. No install is accepted
  // only when kept, the install of the newest lock, is none too. Inputs or settings that
  // cannot be read return their Missing, whose fix the check gives.
  function acceptedInstall(install, base, context, kept, homes) {
    if (install === undefined) return kept === undefined;
    if (!Array.isArray(install)) return false;
    let setting;
    let most;
    try {
      most = relockSettings(context).minutes;
      setting = installOf(context.inputs, context.workingFolder || process.cwd(), context.env);
    } catch (error) {
      if (error instanceof Missing) return error;
      throw error;
    }
    const repositories = base.map((one) => one.repository);
    const seen = new Set();
    const folders = folderSettings(context.inputs, context.workingFolder || process.cwd(),
      context.env);
    try {
      return install.every((entry) => {
        if (!isObject(entry) || !Object.keys(entry).every((key) =>
          ['repository', 'command', 'minutes'].includes(key))) return false;
        const { repository, command, minutes } = entry;
        if (!repositories.includes(repository) || seen.has(repository)) return false;
        seen.add(repository);
        const folder = repository === undefined ? undefined : homes.get(repository);
        const own = typeof folder === 'string' && folder.startsWith(`${FOLDERS}/`)
          ? folders(folder) : null;
        const allowed = own ? own.install : repository === undefined ? setting : undefined;
        return typeof command === 'string' && command === allowed &&
          Number.isInteger(minutes) && minutes >= 1 && minutes <= (own ? own.minutes : most);
      });
    } catch (error) {
      if (error instanceof Missing) return error;
      throw error;
    }
  }

  // selfRelock finds, in run, what a new lock of the criteria version that the newest lock of
  // state locks must keep, and reports whether it found nothing. The run locks such a version
  // again by itself, with no member's word: a check whose command changed with the build
  // plan, a check that the run's cause asks the writer to write again (keptFiles), a new
  // commit of the checks or a new step manifest. lock fills each command and format from the
  // targeted row of the check's path in the build plan and records the step manifest from
  // that plan, so in a check each command and format must be those of the plan of lockPlan,
  // as a push holds them to the plan of the store (commands), and in a check and a push the
  // step manifest must be the one that lock records with that plan (sameManifest): a
  // relock cannot slip in another command, such as an install. A check with no build plan
  // leaves both to the push, which needs one. A manifest whose install cannot be computed
  // gets the fix of that.
  function selfRelock(run, data, state) {
    const { context } = run;
    const { doc } = state.newest;
    const plan = lockPlan(context);
    if (!plan || !isObject(doc)) return true;
    let found = false;
    if (context.mode === 'check' && !context.offline) {
      const table = tableOf(plan);
      const folders = checkFolders(data, context.env || {}, 'lock', null, inputsQory(context));
      for (const check of data.checks) {
        const got = rowOf(table, check, folders.get(check));
        const line = got.command ? rowLine(check, got) : null;
        if (line) {
          run.find(line);
          found = true;
        }
      }
      if (found) return false;
    }
    const manifest = sameManifest(data, doc, plan, context);
    if (manifest instanceof Missing) {
      run.find([manifest.message, ...manifest.more].join('\n'));
      return false;
    }
    if (!manifest) {
      run.find('Lock the draft again with checks.cjs lock: its step_manifest is not the one of ' +
        `the build plan.\n${FILE} locks criteria version ${num(data.criteria.version)} again, ` +
        `and lock records the step manifest of build plan version ${num(plan.number)}.`);
      return false;
    }
    return true;
  }

  // lockPlan returns the build plan that a lock follows: in a check, that of draftPlan, else
  // the newest in the store, or null.
  const lockPlan = (context) => (context.mode === 'check' && !context.offline
    ? draftPlan({ cwd: context.workingFolder || process.cwd(),
      inputs: context.inputs || undefined, env: context.env, folder: context.root })
    : storePlan(context));

  // storePlan returns the plan that a push holds a lock to: the newest build plan in the store,
  // else on the fast track the approved proposal (fastPlan of lib/plan.cjs), by the member
  // track of the push's inputs.json, which qory copies from the inputs of Qory Apiary.
  function storePlan(context) {
    const plan = context.newest('build-plan', 'build-plan.md');
    if (plan || !context.inputs) return plan || null;
    const got = repositorySettings.readQory(context.workingFolder || process.cwd(),
      context.inputs, context.env || {});
    return got.problem ? null : lib.fastPlan(context, got.track);
  }

  // tests finds each check of a criterion that criteria version /criteria/version does not
  // plan as Tests. It reads that version only when it is the target, in a check as in a
  // push, so a check and a push agree: the newest lock pushed again, which locks another
  // version, gets the line of ask, or the line to set the target. A check whose artifact
  // folder has no file of the version gets the line to pull it first, and a push whose store
  // has none the line of noCriteria.
  function tests(run, data, state) {
    run.did('criteria');
    const { context } = run;
    const { version } = data.criteria;
    const { target, reachable } = state;
    if (target !== version) {
      if (!reachable) {
        for (const finding of ask(context, state, data, null)) run.find(finding);
      } else {
        run.find(`Set /criteria/version of ${FILE} to ${num(target)}.\n${targetWords(state)}\n` +
          `${FILE} has version ${num(version)}.`);
      }
      return;
    }
    const file = criteriaFile(context, version);
    if (file === null) {
      run.find(context.mode === 'push' ? noCriteria(FILE, context, version)
        : pullCriteria(version));
      return;
    }
    const text = readFile(file, `acceptance-criteria version ${version}`)
      .replace(/\r\n?/g, '\n');
    const planned = new Set(liveIn(text).filter((criterion) => criterion.check === 'Tests')
      .map((criterion) => criterion.id));
    const live = new Map(liveIn(text).map((criterion) => [criterion.id, criterion]));
    data.checks.forEach((check, place) => {
      if (!planned.has(check.criterion)) {
        run.find(`Set the criterion of check ${place + 1} of ${FILE} to a criterion planned as ` +
          `Tests.\nCriteria version ${num(version)} does not plan ${check.criterion} as Tests.`);
      } else if (check.criterion_sha256 === undefined) {
        run.find(`Lock the draft with checks.cjs lock: check ${place + 1} of ${FILE} has no ` +
          `criterion_sha256.\n${check.criterion} needs the hash of its text and check in ` +
          `criteria version ${num(version)}.`);
      } else if (check.criterion_sha256 !== criterionHash(live.get(check.criterion))) {
        run.find(`Lock the draft again with checks.cjs lock: criterion_sha256 of check ` +
          `${place + 1} is wrong.\nThe hash of ${check.criterion} in criteria ` +
          `version ${num(version)} is ${criterionHash(live.get(check.criterion))}.`);
      }
    });
    // The record of every live criterion that the question rule reads in a later push.
    const recorded = data.criteria[CRITERIA_HASHES];
    const wanted = criterionHashes(text);
    if (!isObject(recorded)) {
      run.find(`Lock the draft with checks.cjs lock: /criteria/${CRITERIA_HASHES} of ${FILE} is ` +
        `missing.\nIt must have the hash of each criterion of criteria version ${num(version)}.`);
    } else {
      const wrong = [...new Set([...Object.keys(wanted), ...Object.keys(recorded)])]
        .find((id) => hashOf(recorded, id) !== hashOf(wanted, id));
      if (wrong !== undefined) {
        run.find(`Lock the draft again with checks.cjs lock: /criteria/${CRITERIA_HASHES} of ` +
          `${FILE} is wrong.\nThe hash of ${short(wrong, 40)} in criteria version ` +
          `${num(version)} is ${hashOf(wanted, wrong) === undefined
            ? 'none, as it is not live' : hashOf(wanted, wrong)}.`);
      }
    }
    keptFiles(run, data, state);
    unshown(run, data);
    // Each criterion planned as Tests needs a locked check: a lock with none leaves the
    // criterion with no check that binds the build. An id has at most 7 characters, so the
    // first line stays within 100.
    const locked = new Set(data.checks.map((check) => check.criterion));
    for (const id of planned) {
      if (!locked.has(id)) {
        run.find(`Add a check of ${id} to ${FILE}, then lock again.\nCriteria version ` +
          `${num(version)} plans ${id} as Tests, and no check of the lock has it.`);
      }
    }
  }

  // unshown finds a lock of the fast track whose kind has fails_first and whose checks all passed
  // on the start commit (already_met): no test shows what the change repairs. A check with
  // failed_with failed there, and one with not_run did not run.
  function unshown(run, data) {
    if (!data.checks.length || !data.checks.every((check) => check.already_met === true)) return;
    const plan = lockPlan(run.context);
    if (!plan || !plan.fast || !lib.kindIs(lib.TRACK_LISTS, plan.kind, 'fails_first')) return;
    run.find(`Stop the run: no test shows the bug.\nEach check of ${FILE} passed before the ` +
      `change, and for ${plan.kind} at least one must fail.`);
  }

  // commands finds, in a push, each check of data whose command or format is not that of the
  // targeted row of its path in the newest build plan in the store, the command filled with
  // the path (checkRow of lib/plan.cjs), a path that no row or two rows match or that the
  // lock cannot put in a shell command, and each check that folderProblems finds. lock fills
  // each command and format from the build plan that the run started with, and run locked
  // runs no other command. A store with no build plan, or a plan with no targeted command,
  // fails every lock.
  function commands(run, data) {
    const { context } = run;
    run.did('commands');
    const plan = storePlan(context);
    if (!plan) {
      run.find(`Store the build plan before you push ${FILE}.\nThe push check found no ` +
        'version of it.');
      return;
    }
    const table = tableOf(plan);
    // The folder of each check, by the folders of the run that the copy of inputs.json of the
    // push lists: the commands of a check of another folder are in its section.
    const folders = checkFolders(data, {}, 'push', null, inputsQory(context));
    if (data.checks.some((check) => !folders.get(check)) &&
      !(table.commands.targeted || []).some((row) => row.command)) {
      run.find(`Set a targeted command in ## Commands of the ${plan.fast ? 'proposal'
        : 'build plan'}, then push it.\n${plan.fast ? 'The approved proposal'
        : `Build plan version ${num(plan.number)}`} has none, so no check of ${FILE} can run.`);
      return;
    }
    data.checks.forEach((check) => {
      const got = rowOf(table, check, folders.get(check));
      const shown = short(check.path, 60);
      if (got.problem) {
        run.find(got.problem.join('\n'));
      } else if (!got.command) {
        run.find(`Set a command in targeted row ${got.row.row} of the build plan, then push ` +
          `it.\nThe row of ${shown} has none, so the check of ${check.criterion} cannot run.`);
      } else if (rowLine(check, got)) {
        run.find(rowLine(check, got));
      }
    });
    for (const clash of folderProblems(table, data.checks, folders)) {
      run.find(clash.join('\n'));
    }
  }

  // cloned finds, in a push with the folder of push --clone, each locked file whose bytes in
  // that clone of the pushed commit differ from its sha256 in data, or that the clone lacks.
  // It reads the files with lockReader.hashes, which follows no link, and runs nothing. With
  // no clone it finds nothing. A file with repository is read at .qory/repositories/<path> of
  // the clone, where qory clones each further repository at its start commit, or, when
  // `repository` is the name of a folder of a change request with why source in the
  // inputs.json of --inputs, at .qory/change-requests/<name>/<path>, where qory puts that
  // folder at the session's head. It finds the folder by its name, never by the path of its
  // entry of qory.start_commits, which keeps its path on the host.
  function cloned(run, data) {
    const { clone } = run.context;
    if (!clone) return;
    if (!fs.existsSync(clone) || !fs.statSync(clone).isDirectory()) {
      throw new Missing('Give --clone the folder of the clone of the pushed commit.\n' +
        `${quote(clone)} is no folder.`);
    }
    run.did('files in the clone');
    const where = (file) => (file.folder ? `${file.folder}/${file.path}` : file.path);
    const files = lockedFiles(data, {}, 'push', null, inputsQory(run.context));
    const { found, problems } = lockReader.hashes(clone, files, {
      missing: (file) => `Commit ${short(where(file))}, then lock the checks again.\n` +
        `${FILE} locks ${quote(where(file))}, and the pushed commit has no such file.`,
      unreadable: (file) => 'Ask a workspace member for help: a locked file in the pushed ' +
        `commit cannot be read.\n${quote(where(file))} cannot be read.`,
    });
    for (const problem of problems) run.find([].concat(problem).join('\n'));
    for (const [file, hash] of found) {
      if (hash === file.entry.sha256) continue;
      run.find(`Lock the checks again: ${short(where(file))} differs in the pushed ` +
        `commit.\n${FILE} has the sha256 ${file.entry.sha256}, and the file in the commit has ` +
        `${hash}.`);
    }
  }

  // keptFiles finds each check of data, a new lock, that does not keep what the newest lock
  // has for the same criterion hash: a criterion that did not change keeps its checks, as a
  // whole list (keeps), unless the run's cause names it (lib/rewrites.cjs). A newest lock whose
  // commit HEAD does not descend from counts as none, as for the verb changes and the guard
  // (writable): every criterion is new, so no check is kept. The lock pushed
  // again is the newest lock, and a push whose store lacks
  // the newest lock gets a finding: the check fails closed.
  // A push does not hold kept checks: it has no record of the run's cause, so it lets a
  // changed check of a criterion that did not change through. qory lets only a session of
  // write-acceptance-checks push a lock (qory cmd/withheld.go:60-86), and there lock checks
  // the draft against the records first and needs the check review of each changed check
  // (unreviewed).
  function keptFiles(run, data, state) {
    if (state.same || !state.newest) return;
    const number = num(state.newest.number);
    const last = state.newest.doc;
    if (!isObject(last)) {
      run.find(`Report to a member: the store lacks acceptance-lock version ${number}.\n` +
        'The check cannot compare the checks that did not change, so the lock is refused.');
      return;
    }
    const { context } = run;
    const top = context.workingFolder || process.cwd();
    if (context.mode !== 'push' &&
      !git.descends(top, context.env, last.commit, git.head(top, context.env))) return;
    const before = Array.isArray(last.checks) ? last.checks.filter(isObject) : [];
    const cause = context.mode === 'push' ? null : rewrites.causes(context.root, context.env);
    for (const criterion of new Set(data.checks.map((check) => check.criterion))) {
      const now = data.checks.filter((check) => check.criterion === criterion);
      const old = before.filter((check) => check.criterion === criterion);
      if (!old.some((check) => check.criterion_sha256 !== undefined &&
        now.some((one) => one.criterion_sha256 === check.criterion_sha256))) continue;
      if (cause === null || cause.has(criterion)) continue;
      const left = [...old];
      now.forEach((check) => {
        const at = left.findIndex((one) => keeps(one, check));
        if (at >= 0) {
          left.splice(at, 1);
        } else {
          run.find(`Restore check ${data.checks.indexOf(check) + 1} of ${FILE} as ` +
            `acceptance-lock version ${number} has it.\n${criterion} did not change, and no ` +
            'cause of the run names it, so its checks keep their sha256, path, and failed_with ' +
            'or not_run.');
        }
      });
      if (now.length < old.length) {
        run.find(`Add back the check of ${criterion} that ${FILE} leaves out.\n` +
          `acceptance-lock version ${number} has ${plural(old.length - now.length,
            'more check')} of ${criterion}, which did not change.`);
      }
    }
  }

  // gate returns the findings of lock on the result of each new check of data, a draft that
  // passed its check, in the artifact folder root: a check that the newest lock that counts
  // lacks with the same members. Under the rule of lib/branch-commits.cjs and off the base, a
  // new check has "not_run": "branch-commits" and no failed_with, as no check ran on the
  // checkout; else it has failed_with, the exit of its run on the start commit, and no not_run.
  // A check that the newest lock has keeps its values, and keptFiles of the check compares it.
  // A kept check whose command changed took failed_with from the run of rerunKept; with the
  // not_run of that run off the base, it gets the rule of a new check. The schema of the
  // check, which passed, limits each criterion to an id such as ac-4, and gives each check
  // exactly one of failed_with, not_run and already_met.
  // A new check with "already_met": true passed on the start commit, and has no failed_with.
  // That member is the claim that the start commit already meets the criterion. It is part
  // of the draft that the check review judges (unreviewed; lockSha of lib/ledger.cjs keeps
  // it in the hash), so a clean review of the draft is the review of the claim, and a draft
  // that turns a kept check with failed_with into one that is already met needs it too.
  // run locked on the start commit then holds the check to it: it must pass (verbs/run.cjs).
  function gate(data, root, io) {
    if (!isObject(data) || !Array.isArray(data.checks)) return [];
    const state = branches.branchState(io, 'lock');
    const off = branches.offBase(state);
    const context = new Context(root, 'check', io.home);
    context.requireIndex('acceptance-lock');
    const last = newestOf(history(context, JSON.stringify(data)).all);
    const before = last && isObject(last.doc) && Array.isArray(last.doc.checks)
      ? last.doc.checks.filter(isObject) : [];
    // A second copy of a carried check never reaches the gate: keptFiles finds it.
    const found = [];
    data.checks.forEach((check, place) => {
      if (!isObject(check)) return;
      const kept = before.find((old) => old.criterion === check.criterion && keeps(old, check));
      const met = check.already_met !== undefined;
      if (kept && (met ? kept.already_met === check.already_met
        : check.failed_with !== undefined || kept.not_run === check.not_run)) return;
      const which = `check ${place + 1} of ${FILE}`;
      if (off && check.not_run !== branches.NOT_RUN) {
        found.push([`Set "not_run": "${branches.NOT_RUN}" in ${which}, in place of failed_with.`,
          branches.branchCause(state)]);
      } else if (!off && !met && check.failed_with === undefined) {
        found.push([`Set failed_with in ${which} to the exit of its run on the start commit.`,
          `${check.criterion} has a new check, and a new check must fail on ` +
          'the start commit before the lock.']);
      }
    });
    return found;
  }

  // unobserved returns a finding for each check of data with no observed line, which the
  // verification shows the member as how the criterion was checked (verbs/matrix.cjs).
  function unobserved(data) {
    const found = [];
    (Array.isArray(data.checks) ? data.checks : []).forEach((check, place) => {
      if (!isObject(check) || check.observed !== undefined) return;
      found.push([`Add "observed" to check ${place + 1} of ${FILE}, then lock again.`,
        `It is one sentence of how the check tests ${check.criterion}, such as ` +
        '"Exported 3 orders and counted the rows."']);
    });
    return found;
  }

  // fillLock fills a draft of the lock for lock <file>. It cuts each observed line first
  // (cutObserved of lib/ledger.cjs), as unreviewed compares it with the cut one of the newest
  // lock. It fills the criterion hashes (fillCriteria) and the commands (fillCommands), both from
  // folder, the artifact folder of the draft, and then the result of each kept check whose
  // command changed (rerunKept), and returns the first findings, with which lock records no step
  // manifest. It records the criterion of each line of rerunKept as a cause of the run under
  // the key lock (lib/rewrites.cjs), so that the writer may write that check again.
  function fillLock(data, folder, io) {
    ledger.cutObserved(data);
    fillCriteria(data, folder);
    const found = fillCommands(data, io, folder);
    if (found.length) return found;
    const missing = unobserved(data);
    if (missing.length) return missing;
    const review = unreviewed(data, folder, io);
    if (review.length) return review;
    const kept = rerunKept(data, folder, io);
    rewrites.record(folder, io.env, 'lock', kept.map((one) =>
      new RegExp(`^${REWRITE} (ac-[1-9][0-9]*) `).exec(one)).filter(Boolean)
      .map((one) => one[1]));
    return kept.length ? kept : rewritten(data, folder, io);
  }

  // unreviewed returns the findings of the check review of data, a draft that fillCommands
  // filled in the artifact folder folder, when a check of data does not keep the check of its
  // criterion in the newest lock (keeps), a new check included: the report of check-reviewer
  // for the draft, as step end checks done reads it (lib/ledger.cjs, unpassed), must have no
  // blocking finding. The push holds no kept check (keptFiles), so the review judges each
  // changed check before any push. A lock that changes only commands, the commit or the step
  // manifest keeps every check and needs no review, unless a cause of the run of the session
  // (lib/rewrites.cjs) names a criterion of the draft: the writer may keep the check of a
  // cause, and the review judges why. A check that the draft has as already met and the
  // newest lock does not is no kept check: the review judges its claim, as it judges an
  // observed line that changed. io is the io of lock.
  function unreviewed(data, folder, io) {
    if (!io || !isObject(data) || !Array.isArray(data.checks)) return [];
    const context = new Context(folder, 'check', io.home);
    const last = context.index ? newestOf(history(context, JSON.stringify(data)).all) : null;
    const before = last && isObject(last.doc) && Array.isArray(last.doc.checks)
      ? last.doc.checks.filter(isObject) : [];
    const causes = rewrites.causes(folder, io.env);
    if (data.checks.every((check) => isObject(check) && !causes.has(check.criterion) &&
      before.some((old) => old.criterion === check.criterion && keeps(old, check) &&
        old.observed === check.observed &&
        (check.already_met === undefined || old.already_met === check.already_met)))) {
      return [];
    }
    return ledger.unpassed(io, { id: 'checks', kind: 'checks' }, folder,
      { text: JSON.stringify(data), again: 'lock again' }).findings;
  }

  // rewrote returns { last, doc, ids } for data, a draft in the artifact folder folder: last is
  // the newest lock in the index of folder, doc its document, and ids the set of the criteria
  // that did not change, by their hash, and whose check the draft does not keep: the
  // checks that the draft writes again (lib/kept-checks.cjs). With no such lock, ids is
  // empty. io is the io of lock.
  function rewrote(data, folder, io) {
    const none = { last: null, doc: null, ids: new Set() };
    if (!io || !isObject(data) || !Array.isArray(data.checks)) return none;
    const context = new Context(folder, 'check', io.home);
    if (!context.index) return none;
    const last = newestOf(history(context, JSON.stringify(data)).all);
    const doc = last && isObject(last.doc) ? last.doc : null;
    if (!doc || !Array.isArray(doc.checks)) return none;
    return { last, doc, ids: new Set(rewrittenChecks(doc.checks, data.checks)) };
  }

  // rewritten returns a finding for each check of a criterion that did not change, that a
  // draft writes again, and whose file the draft locks with the bytes that the start commit of
  // its repository has, when the newest lock records other bytes: a session before this run
  // changed the locked check, and the draft keeps that change as it is. The start commit of
  // each repository is the one of qory.start_commits in the inputs.json of --inputs, not the
  // start_commit that the writer writes;
  // with none, such as outside a run, there is no finding. New bytes of the writer are no
  // finding: the check review judges them (unreviewed). io is the io of lock, folder the
  // artifact folder.
  function rewritten(data, folder, io) {
    const { last, doc, ids } = rewrote(data, folder, io);
    if (!ids.size || io.inputs === null || io.inputs === undefined) return [];
    const start = starts.readStart(io.cwd, io.inputs, io.env);
    const top = fs.realpathSync(io.cwd);
    const files = lockedFiles(doc, io.env || {}, 'lock', io) || [];
    const found = [];
    for (const file of files) {
      if (file.problem || !ids.has(file.entry.criterion)) continue;
      const draft = data.checks.find((check) => isObject(check) &&
        check.criterion === file.entry.criterion && check.path === file.entry.path &&
        check.repository === file.entry.repository);
      const home = file.folder ? path.join(top, file.folder) : top;
      const at = realOf(home, '');
      const commits = [...new Set((start.commits || []).filter((one) =>
        realOf(one.path, '') === at).map((one) => one.commit))];
      if (!draft || commits.length !== 1) continue;
      const shown = git.git(home, ['cat-file', 'blob', `${commits[0]}:${path.posix.normalize(
        file.path)}`], { env: io.env, raw: true });
      if (shown.error || shown.status !== 0) continue;
      const hash = crypto.createHash('sha256').update(shown.stdout).digest('hex');
      if (hash === file.entry.sha256 || draft.sha256 !== hash) continue;
      found.push([`Write ${short(file.path, 50)} again, or restore it as acceptance-lock ` +
        `version ${num(last.number)} locks it.`, `The start commit has a change of the check ` +
        `of ${file.entry.criterion} that a session before this run made, and the draft keeps ` +
        'it as it is.']);
    }
    return found;
  }

  // rerunKept runs each check of data, a draft whose commands fillCommands filled, in the
  // artifact folder folder, that keeps a check of the newest lock with another command and
  // has failed_with: that exit came from the other command. It runs the check as
  // `run targeted <path>` does, with the --inputs of lock, through the verb run of the
  // registry, so the run has the same checkout, time limit and record in .reports/runs/, and
  // sets failed_with to the exit of a red run. Off the base under the rule of
  // lib/branch-commits.cjs, where run targeted runs no check, it sets "not_run":
  // "branch-commits" in place of failed_with, as run targeted asks. It returns the findings:
  // a green run, which proves nothing, and a run with no exit, each a line for the writer to
  // write the check of its criterion again, with its path, its command and the record of the
  // run, and a run that did not happen, with the stop of the run: a stop is a fault of the
  // setup, which no writer fixes. A check with not_run keeps it: Verify runs it first.
  function rerunKept(data, folder, io) {
    if (!io || !isObject(data) || !Array.isArray(data.checks)) return [];
    const context = new Context(folder, 'check', io.home);
    if (!context.index) return [];
    const last = newestOf(history(context, JSON.stringify(data)).all);
    const before = last && isObject(last.doc) && Array.isArray(last.doc.checks)
      ? last.doc.checks.filter(isObject) : [];
    const changed = data.checks.filter((check) => isObject(check) &&
      (check.failed_with !== undefined || check.already_met === true) && before.some((old) =>
        old.criterion === check.criterion && old.command !== check.command && keeps(old, check)));
    if (!changed.length) return [];
    const state = branches.branchState(io, 'lock');
    if (branches.offBase(state)) {
      for (const check of changed) {
        delete check.failed_with;
        delete check.already_met;
        check.not_run = branches.NOT_RUN;
      }
      return [];
    }
    const found = [];
    // again returns the line for the writer: the check proves nothing with the new command, so
    // the writer writes it again, and the run's cause names its criterion (lib/rewrites.cjs).
    const again = (check, why, line) => [`${REWRITE} ${check.criterion} again: its locked ` +
      `check ${why} with the build plan's new command.`, `Path: ${short(String(check.path), 60)}`,
    `Command: ${check.command}`, line].join('\n');
    const folders = checkFolders(data, io.env || {}, 'lock', io);
    for (const check of changed) {
      const ran = runTargeted(io, check.path, folders.get(check));
      if (ran.stop) {
        found.push([`${SETUP} ${check.criterion}, then lock again.`, `${short(check.path, 60)} ` +
          'did not run with the command of its targeted row.', ...ran.stop.slice(0, 2)]
          .join('\n'));
      } else if (check.already_met === true) {
        // A check that is already met keeps its claim only while it passes.
        if (ran.state !== 'green') found.push(again(check, 'did not pass', ran.line));
      } else if (ran.state === 'green') {
        found.push(again(check, 'passed', ran.line));
      } else if (ran.state === 'red' && Number.isInteger(ran.exit)) {
        check.failed_with = ran.exit;
      } else {
        found.push(again(check, 'gave no result', ran.line));
      }
    }
    return found;
  }

  // runTargeted runs `run targeted path` with the io of lock and its --inputs, through the
  // verb run of the registry, and returns { state, exit, line } from its record, line the
  // line that names the record, or { stop } with the lines of a stop of the run. A path of
  // the folder of a change request, folder as lockedFiles gives it, runs with --folder and
  // the folder's name. everySkip keeps each skipped test red: a locked check skips no test.
  function runTargeted(io, file, folder = '') {
    const verb = io.registry().verbs.run;
    const lines = [];
    const print = (findings, end) => {
      for (const finding of findings) lines.push(...[].concat(finding).join('\n').split('\n'));
      if (end !== null && end !== undefined) lines.push(String(end));
    };
    const sink = { write: (text) => lines.push(...String(text).split('\n').filter(Boolean)) };
    const sub = { ...io, out: sink, err: sink, print, firstLine: undefined, everySkip: true };
    const rest = [file, ...(io.inputs ? ['--inputs', io.inputs] : []),
      ...(folder.startsWith(`${FOLDERS}/`) ? ['--folder', folder.slice(FOLDERS.length + 1)] : [])];
    try {
      const why = verb.args(sub, 'targeted', rest);
      if (why) return { stop: why.split('\n') };
      verb.run(sub, 'targeted', rest);
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return { stop: [error.message, ...(error.more || [])].join('\n').split('\n') };
    }
    const line = lines.find((one) => one.startsWith('The output and the record are in')) || '';
    const id = /, as (\S+)\.$/.exec(line);
    const record = id && lib.readRecords(lib.artifactFolder(io)).find((one) => one.id === id[1]);
    // The exit of a run that ran out of memory is no result of the check.
    return record ? { state: record.state, exit: record.oom_killed ? null : record.exit, line }
      : { state: null, line };
  }

  // draftPlan returns the build plan that lock writes the commands of a draft from, and that
  // every check of a draft compares them with (selfRelock), or null: with inputs, the path of
  // --inputs from cwd, the newest plan of qory.start_artifacts in that file, else that of
  // folder, the artifact folder of the draft, also with a start_artifacts of "", a run with
  // no store. With io, the io of lock, a run, whose inputs.json in the harness home has
  // qory.run_id, throws Missing for a missing inputs (startOnly). env is the environment of the
  // call.
  function draftPlan({ cwd, inputs, env, folder, io = null }) {
    const start = starts.readStart(cwd, inputs, env);
    if (io) starts.startOnly(io, inputs, 'lock');
    const from = artifactFolder(starts.planIo({ cwd, env, artifacts: [folder] }, undefined,
      start));
    const context = new Context(from, 'check', null);
    return context.newest('build-plan', 'build-plan.md') ||
      (inputs === undefined ? null : lib.fastPlan(context, start.track));
  }

  // fillCommands writes into each check of data, a draft of the lock in the artifact folder
  // folder, the command and the format of the targeted row of its path in the newest build
  // plan, the command filled with the path relative to the check's repository (checkRow of
  // lib/plan.cjs), as the push check reads them (commands), also for a check that the newest lock
  // keeps. A check in the folder of a change request takes the row of the commands of that folder
  // (rowOf). The build plan is the one of draftPlan: that of qory.start_artifacts in the
  // inputs.json of lock --inputs, and without --inputs outside a run, or with an empty
  // start_artifacts, the one of the artifact folder; in a run, no --inputs exits 3. It
  // returns the findings, each the fix and the cause, both with the check's path: a path that
  // no row or two rows match, or that the lock cannot put in a shell command, and each check
  // that folderProblems finds among the others. It skips each check with no row, and lock
  // exits 1 with the findings and writes nothing, so the writer fixes them as any other
  // finding of lock. A row with no command
  // leaves the check as the draft has it, and the push check finds it; so does a draft with
  // no plan, whose lock exits 3 in recordPlan.
  function fillCommands(data, io, folder) {
    if (!io || !isObject(data) || !Array.isArray(data.checks)) return [];
    const plan = draftPlan({ cwd: io.cwd, inputs: io.inputs === null ? undefined : io.inputs,
      env: io.env, folder, io });
    if (!plan) return [];
    const table = tableOf(plan);
    const folders = checkFolders(data, io.env || {}, 'lock', io);
    const checks = data.checks.filter((check) => isObject(check) &&
      typeof check.path === 'string');
    const found = [];
    const filled = [];
    for (const check of checks) {
      const got = rowOf(table, check, folders.get(check));
      if (got.problem) {
        found.push(got.problem);
        continue;
      }
      filled.push(check);
      if (!got.command) continue;
      check.command = got.command;
      if (got.row.format) check.format = got.row.format;
    }
    return found.concat(folderProblems(table, filled, folders));
  }

  // fillCriteria writes criterion_sha256 into each check of data, a draft of the lock, and the
  // hash of every live criterion into /criteria/sha256, from the criteria version that data
  // lists, in the artifact folder folder: the hash of the criterion of the check. It leaves a
  // check of a criterion that the version does not list with none, and does nothing when the
  // folder has no such version; the check of the draft reports both.
  function fillCriteria(data, folder) {
    if (!isObject(data) || !isObject(data.criteria) || !Array.isArray(data.checks)) return;
    const file = criteriaFile({ store: folder }, data.criteria.version);
    if (file === null) return;
    const text = readFile(file, 'acceptance-criteria').replace(/\r\n?/g, '\n');
    const live = new Map(liveIn(text).map((criterion) => [criterion.id, criterion]));
    data.criteria[CRITERIA_HASHES] = criterionHashes(text);
    for (const check of data.checks.filter(isObject)) {
      if (live.has(check.criterion)) {
        check.criterion_sha256 = criterionHash(live.get(check.criterion));
      } else {
        delete check.criterion_sha256;
      }
    }
  }

  // FURTHER is the folder under the working folder where qory run fetches each further
  // repository of a run, at the repository's path (qory docs/run.md, "fetches them";
  // running-a-software-workflow, "Further repositories"). FOLDERS has the folder of each
  // change request other than the working folder, by its name (lib/start.cjs).
  const FURTHER = '.qory/repositories';

  // runRepositories returns { paths, lower }: paths, as repositoriesOf returns them, as
  // written in the list, and the same paths in lower case, or null outside a run. The first
  // is the run's repository (qory CHANGELOG, "the first entry of `QORY_RUN_REPOSITORIES`"),
  // and the others are its further repositories. qory compares the paths in any letter case
  // on github.com (qory docs/run.md, "On github.com, a path is owner/name, in any letter
  // case"), so the lock compares them in lower case, and reads a further repository from its
  // folder as written in the list.
  function runRepositories(paths) {
    return paths[0] ? { paths, lower: paths.map((one) => one.toLowerCase()) } : null;
  }

  // repositoryFolder returns where the file of a check whose `repository` is value lies: a folder
  // name before a path. qory is the member qory of the run's inputs.json, or null when the folders
  // of the run are unknown; listed is runRepositories of the call, or null; top returns the top
  // folder of the working folder, or null (topOf). It returns { folder, name }: folder below the
  // working folder, and name, the name of the folder or the path of the further repository, as the
  // step manifest names it. A name of a folder of qory.change_requests with why source, which every
  // run of the work item has (lastingFolders of lib/plan.cjs), gives that folder; a
  // path of a further repository, or any value when listed is null, gives its folder under
  // FURTHER. Else it returns { cause }, the kind of fault: 'both', a name that is also a path
  // of listed: a name ends in a hash, and a path has none, so the match is a fault; 'named', a
  // folder of this run only; 'run', the run's repository; 'lacks', a name of no folder of a
  // run with folders other than the working folder (oneFolder of lib/plan.cjs); 'gone', such
  // a name in a stored lock (stored) in a run with one folder, a folder of an earlier run;
  // 'path', a path of a repository that the run has only as folders: one that listed lacks,
  // or whose folder under FURTHER top lacks, in a run with lasting folders; 'none', a path
  // that listed lacks in a run with none, and a name in a draft there.
  function repositoryFolder(value, options = {}) {
    const { qory = null, listed = null, top = null, stored = false } = options;
    const lasting = qory ? lib.lastingFolders(qory) || new Map() : new Map();
    const folders = qory ? starts.foldersOf(qory, (why) => new Missing('Report to a member: ' +
      'inputs.json lists a change request of another form.', [`${why}.`])) : [];
    const at = listed ? listed.lower.indexOf(value.toLowerCase()) : -1;
    if (folders.some((one) => one.name === value)) {
      if (at >= 0) return { cause: 'both' };
      return lasting.has(value) ? { folder: `${FOLDERS}/${value}`, name: value }
        : { cause: 'named' };
    }
    if (at === 0) return { cause: 'run' };
    if (at > 0) {
      const spelled = listed.paths[at];
      const folder = `${FURTHER}/${spelled}`;
      const root = lasting.size && top ? top() : null;
      if (root && !isFolder(path.join(root, folder))) return { cause: 'path' };
      return { folder, name: spelled };
    }
    if (listed === null) return { folder: `${FURTHER}/${value}`, name: value };
    if (qory && FOLDER_NAME.test(value)) {
      if (!lib.oneFolder(qory)) return { cause: 'lacks' };
      if (stored) return { cause: 'gone' };
    }
    return { cause: lasting.size ? 'path' : 'none' };
  }

  // topOf returns a function that returns the top folder of the checkout of io.cwd, as git
  // finds it once, also from a folder below it, or null when git finds none.
  function topOf(io) {
    let found;
    return () => {
      if (found === undefined) {
        try {
          found = git.top(Missing, io.cwd, io.env);
        } catch (error) {
          if (!(error instanceof Missing)) throw error;
          found = null;
        }
      }
      return found;
    };
  }

  // isFolder reports whether file is a folder, after links.
  const isFolder = (file) => {
    try {
      return fs.statSync(file).isDirectory();
    } catch {
      return false;
    }
  };

  // repositoryProblem returns the fix and the cause of cause, as repositoryFolder returns it,
  // for check which, `check <n>`, whose `repository` is value.
  function repositoryProblem(cause, which, value) {
    const shown = `\`repository\` is "${value}"`;
    const set = `Set \`repository\` of ${which} of ${FILE}`;
    return {
      both: ['Report to a member: a folder of the run has the name of a repository.',
        `${shown}, the name of a folder and the path of a repository of the run.`],
      named: [`Write ${which} of ${FILE} in another folder: this run alone has its folder.`,
        `${shown}, a folder that the next run of the work item lacks.`],
      run: [`Remove \`repository\` from ${which} of ${FILE}.`,
        `${shown}, the run's repository.`],
      lacks: [`${set} to the name of a folder of the run.`,
        `${shown}, and the run has no such folder.`],
      gone: ['Lock the checks again.', `${shown}, and the run has no such folder.`],
      path: [`${set} to the name of the check's folder.`,
        `${shown}, a repository path, and the run has no read-only copy of it.`],
      none: [`Remove \`repository\` from ${which} of ${FILE}.`,
        `${shown}, and the run has no such repository.`],
    }[cause];
  }

  // runQory returns the member qory of inputs.json for the folders of the run in lockedFiles:
  // qory, when the caller gives it, else, in a run, whose inputs.json in the harness home of
  // io has qory.run_id, that of the harness home, else null.
  function runQory(io, verb, qory) {
    if (qory !== undefined) return qory;
    return io && starts.runId(io, verb) ? starts.homeQory(io, verb) : null;
  }

  // inputsQory returns the member qory of the inputs.json of context, the file of --inputs of
  // a check or a push, or null without one, or when it cannot be read: a push reads the folders
  // of the run from it, as the session has none.
  function inputsQory(context) {
    if (!context.inputs) return null;
    const got = repositorySettings.readQory(context.workingFolder || process.cwd(),
      context.inputs, context.env || {});
    return !got.problem && isObject(got.qory) ? got.qory : null;
  }

  // listCause returns why the run of io has no list of its repositories.
  function listCause(io, env) {
    if (lib.memberRun(io)) return 'inputs.json of the harness home has no qory.repositories.';
    return env.QORY_RUN_REPOSITORIES === undefined ? 'QORY_RUN_REPOSITORIES is not set.'
      : `QORY_RUN_REPOSITORIES is "${env.QORY_RUN_REPOSITORIES}".`;
  }

  // lockedFiles returns the files that the lock data lists for checks.cjs lock and lock
  // --verify: the file of each check, with name, as repositoryFolder gives it, for a check with
  // `repository`. A file with no `repository` is in the run's repository, the working folder;
  // a file with `repository` is in the folder that repositoryFolder gives, with the folders of
  // the run in qory (runQory), the repositories of the run (repositoriesOf of lib/start.cjs) and
  // the working folder of io, or has the problem of its cause. In a run, the run's repository is
  // the working folder, and its files have no `repository`. It returns null when data has no
  // list of checks, so that lock reports the finding of the schema.
  //
  // Only lock, lock --verify, step end and the tool guard call it with io. The push check of
  // the type (checks.cjs push) gives qory from its --inputs and does not test the rest of
  // `repository`: qory runs it outside the session, with no QORY_RUN_REPOSITORIES. Verify's
  // `lock --verify --version <N>` is the test that binds. So in a run, when inputs.json in the
  // harness home of io has qory.run_id (runId of lib/start.cjs), a list that is not set, is
  // empty or has an empty first entry exits 3, and only outside a run, or with no io, is the
  // test left out; QORY_RUN_ID counts for nothing. Only qory sets the list, so the line sends
  // the session to a member. verb is `lock`, `lock --verify` or `step end`.
  function lockedFiles(data, env = {}, verb = 'lock', io = null, qory = undefined) {
    if (!isObject(data) || !Array.isArray(data.checks)) return null;
    const listed = runRepositories(starts.repositoriesOf(io, env));
    if (listed === null && io && starts.runId(io, verb)) {
      throw new Missing('Report to a member: the run has no list of its repositories, so ' +
        `${verb} cannot check them.`, [listCause(io, env)]);
    }
    const known = runQory(io, verb, qory);
    const top = io && io.cwd ? topOf(io) : null;
    const out = [];
    for (const [at, entry] of data.checks.entries()) {
      if (!isObject(entry) || typeof entry.path !== 'string' ||
        !['string', 'undefined'].includes(typeof entry.repository)) return null;
      const got = entry.repository === undefined ? { folder: '' }
        : repositoryFolder(entry.repository, { qory: known, listed, top,
          stored: verb !== 'lock' });
      // record is what `writable` reads of a check: the id of its criterion, its hash and the
      // criteria version of the lock.
      const record = { criterion: entry.criterion, hash: entry.criterion_sha256,
        version: isObject(data.criteria) ? data.criteria.version : undefined };
      out.push({ folder: got.folder || '', path: entry.path, entry, record,
        ...(got.name === undefined ? {} : { name: got.name }),
        ...(got.cause ? { problem: repositoryProblem(got.cause, `check ${at + 1}`,
          entry.repository) } : {}) });
    }
    return out;
  }

  // lockFolder returns null when dir is the top folder of its repository, as `git rev-parse
  // --show-toplevel` prints it, else the two lines that refuse dir: the fix, then the value.
  // When git exits with an error, the value is the first line that git printed on stderr. A
  // folder in no repository gets the move to the top folder; any other error of git, such as
  // a folder of another owner, does not end with a move, so it goes to a member.
  // A `.git` that an agent of the session makes in a folder gives that folder another top
  // folder, and a run from there passes this test in the session; Verify's `lock --verify
  // --version <N>`, on a new working folder before any agent starts, finds the change
  // (verbs/lock.cjs of running-a-workflow, `lock --verify`).
  // The variables GIT_* of env, which move the repository, are left out of the call, and git
  // reads no global or system config, as in lib/git.cjs, and runs with LC_ALL=C, so that its
  // lines are in English in any locale. verb is `lock`, `lock --verify`, `step end` or `run
  // locked`, the command that the lines name.
  function lockFolder(dir, env = {}, verb = 'lock') {
    const clean = Object.fromEntries(Object.entries(env)
      .filter(([key]) => !key.startsWith('GIT_') && key !== 'LANGUAGE'));
    clean.GIT_CONFIG_NOSYSTEM = '1';
    clean.GIT_CONFIG_GLOBAL = '/dev/null';
    clean.LC_ALL = 'C';
    const ran = childProcess.spawnSync('git', ['rev-parse', '--show-toplevel'],
      { cwd: dir, env: clean, encoding: 'utf8', timeout: 10000 });
    const again = { lock: 'lock again', 'lock --verify': 'verify again' }[verb] ||
      `${verb} again`;
    // A verb such as `run locked` starts with run, so its lines start with Start.
    const start = verb.startsWith('run ') ? `Start ${verb}` : `Run ${verb}`;
    if (ran.error) {
      return [`Put git on PATH, then ${again}: git did not start.`, `${ran.error.message}.`];
    }
    if (ran.status !== 0) {
      const first = String(ran.stderr || '').split('\n').map((line) => line.trim())
        .find(Boolean) || `\`git rev-parse --show-toplevel\` exited with ${ran.status}.`;
      return [/not a git repository/.test(first)
        ? `${start} from the repository's top folder: the working folder is in no ` +
          'repository.'
        : 'Report to a member: `git rev-parse --show-toplevel` failed in the working folder.',
      first];
    }
    let top = null;
    let why = '`git rev-parse --show-toplevel` printed no folder';
    try {
      top = fs.realpathSync(ran.stdout.trim());
      why = `The top folder is ${top}`;
    } catch {
      // why stays the line above.
    }
    if (top === dir) return null;
    return [`${start} from the repository's top folder: the working folder is not that ` +
      'folder.', `${why}, and ${verb} ran in ${dir}.`];
  }

  // The step manifest (contracts/harness/v1/step-manifest.schema.json of qory) is the member
  // step_manifest of a lock: the commands that qory runs in step containers before the
  // session of Verify, and the put-back copy of their second run. The lock writes it from its
  // checks, the build-plan version that it records, the time limit of the targeted checks and
  // the install command of each repository (installsOf), and lock --verify computes it again.
  // schemas/step-manifest.schema.json is qory's file, byte for byte, which scripts/check.sh
  // compares. The lock schema has its definitions under names that start with manifest_.
  const SCHEMAS = path.join(__dirname, '..', 'schemas');
  const AGAIN = 'Lock the checks again: ';

  // folderOf returns the folder of a locked path, or '.' for a path at the top folder.
  const folderOf = (file) => path.posix.dirname(file);

  // repositoryOf returns { repository } of a locked entry, with the name of names for its
  // `repository`, or nothing for the run's repository.
  const repositoryOf = (entry, names) => (entry.repository === undefined ? {}
    : { repository: names.get(entry.repository) || entry.repository });

  // placeKey returns the identity of a { repository?, path } of the manifest.
  const placeKey = (one) => JSON.stringify([one.repository === undefined ? null : one.repository,
    one.path]);

  // once returns list without a second entry of the same placeKey.
  const once = (list) => {
    const seen = new Set();
    return list.filter((one) => !seen.has(placeKey(one)) && seen.add(placeKey(one)));
  };

  // inFolders reports whether one, a { repository?, path } of the manifest, is a folder of
  // folders, put_back.folders, of its repository, or lies in one: '.' has every path of its
  // repository.
  const inFolders = (one, folders) => folders.some((folder) =>
    folder.repository === one.repository && (folder.path === '.' ||
      one.path === folder.path || one.path.startsWith(`${folder.path}/`)));

  // manifestOf returns the step manifest of data, a lock: steps[i] for checks[i], with the id
  // <criterion>-<n>, n counting the checks of the criterion from 1, and put_back. results[i]
  // is the Result file of the targeted row of checks[i], relative to the folder of the
  // check's repository, where qory runs the step, cells the paths of the Files cells of the
  // build plan, minutes the limit of each step, homes the folder of each further repository
  // by its name in QORY_RUN_REPOSITORIES, names that name by the `repository` of the lock, as
  // homesOf returns them, and bases the base commit of each further repository by that name.
  // The run's repository has the lock's commit as its base. A folder is that of a locked
  // file, '.' at the top folder. keep is each Files cell in a folder of its repository, a
  // folder cell without its last /: qory keeps a keep place and each path below it (qory
  // internal/stepclone/putback.go:35 and 148). A folder cell above a folder keeps that
  // folder, so that each keep place lies in a folder, and qory takes no '.' for one. keep has
  // no locked file. A locked file in a kept folder stays read-only, as qory binds the
  // read_only places of each step in the second run too, and never puts one back
  // (stepclone.go:387-399, putback.go:47-63). A cell under the folder of a further
  // repository, or that folder, is a path of that repository.
  function manifestOf(data, { results, cells, minutes, homes, bases, names = new Map() }) {
    const readOnly = once(data.checks.map((entry) => ({ ...repositoryOf(entry, names),
      path: entry.path })));
    const counts = new Map();
    const steps = data.checks.map((check, at) => {
      const count = (counts.get(check.criterion) || 0) + 1;
      counts.set(check.criterion, count);
      return { id: `${check.criterion}-${count}`, ...repositoryOf(check, names),
        command: check.command, result_file: results[at], minutes: minutes[at],
        read_only: readOnly };
    });
    const folders = once(data.checks.map((entry) => ({ ...repositoryOf(entry, names),
      path: folderOf(entry.path) })));
    const further = [...new Set(folders.map((one) => one.repository))]
      .filter((one) => one !== undefined);
    const base = [...(folders.some((one) => one.repository === undefined)
      ? [{ commit: data.commit }] : []),
    ...further.map((repository) => ({ repository, commit: bases.get(repository) || null }))];
    const placeOf = (cell) => {
      for (const [repository, folder] of homes) {
        if (cell === folder) return { repository, path: '.' };
        if (cell.startsWith(`${folder}/`)) {
          return { repository, path: cell.slice(folder.length + 1) };
        }
      }
      return { path: cell };
    };
    const lockedKeys = new Set(readOnly.map(placeKey));
    // keepOf returns the keep places of cell. shortcut: a folder cell that is the folder of a
    // further repository whose top folder is a check folder keeps nothing, as qory takes no
    // '.' for a keep place (step-manifest.schema.json:44-56); replace it when qory does.
    const keepOf = (cell) => {
      const folder = cell.endsWith('/');
      const one = placeOf(folder ? cell.slice(0, -1) : cell);
      if (one.path !== '.' && inFolders(one, folders)) return [one];
      return folder ? folders.filter((each) => each.repository === one.repository &&
        each.path !== '.' && (one.path === '.' || each.path.startsWith(`${one.path}/`))) : [];
    };
    const keep = once(cells.flatMap(keepOf).filter((one) => !lockedKeys.has(placeKey(one))));
    return { steps, put_back: { base, folders, keep, steps: steps.map((step) => step.id) } };
  }

  // filmed returns { steps, inputs } of manifest, a step manifest with start, with the step film
  // after its steps: FILM_STEP of verbs/film.cjs, with minutes and the command of stepCommand
  // for highlight, and the demo scripts as its inputs. The step is in no put_back.steps. A
  // check of a stored lock takes the highlight of its command (commandHighlight), so a command
  // of any other form differs.
  const filmed = (manifest, minutes, highlight) => ({ steps: [...manifest.steps, { ...FILM_STEP,
    command: stepCommand(highlight), read_only: [], minutes }], inputs: ['demo-script'] });

  // inputsHighlight returns the member highlight of inputs, the path of the run's inputs.json,
  // or undefined outside a run. A file that cannot be read has the fault that the limits of
  // writeManifest report first.
  function inputsHighlight(inputs, top, env) {
    if (inputs === undefined) return undefined;
    const got = repositorySettings.readQory(top, inputs, env);
    return got.problem ? undefined : got.highlight;
  }

  // filmStep returns the step of manifest with the id of the step film, or undefined.
  const filmStep = (manifest) => (isObject(manifest) && Array.isArray(manifest.steps)
    ? manifest.steps.find((step) => isObject(step) && step.id === FILM_STEP.id) : undefined);

  // installsOf returns the member install of a step manifest whose put_back.base is base: one
  // entry { repository?, command, minutes } for each repository of base with an install
  // command, in the order of base, with minutes the full-suite limit. The run's repository
  // takes install, the command that its qory.yaml sets, and the folder of a change request the
  // one of its entry, which folders returns for its folder below the working folder as
  // { install, minutes }, with its full-suite limit. homes is the folder of each other
  // repository below the working folder, by its name. A further repository takes none.
  function installsOf(base, { homes, minutes, install, folders }) {
    const out = [];
    for (const one of base) {
      const further = one.repository !== undefined;
      const folder = further ? homes.get(one.repository) : '';
      const own = further && folder !== undefined && folder.startsWith(`${FOLDERS}/`)
        ? folders(folder) : null;
      const command = !further ? install : own ? own.install : undefined;
      if (command !== undefined) {
        out.push({ ...(further ? { repository: one.repository } : {}), command,
          minutes: own ? own.minutes : minutes });
      }
    }
    return out;
  }

  // appInstall returns the install command that the qory.yaml of the run's repository sets, as
  // inputs, the path of the run's inputs.json, gives it (commands of
  // lib/repository-settings.cjs), or undefined. Inputs that cannot be read exit 3 with the fix.
  function appInstall(inputs, top, env) {
    const got = repositorySettings.commands({ inputs, top, env });
    if (got.problem) throw new Missing(got.problem, got.more);
    return got.commands.install;
  }

  // installOf returns the command of appInstall with the fetch commands after it (withFetch).
  const installOf = (inputs, top, env) => withFetch(appInstall(inputs, top, env), inputs, top,
    env);

  // withFetch returns install, an install command, with each command of qory.fetch of inputs
  // after it, joined with &&, as qory runs an install with /bin/sh -c: they fetch the binaries
  // of a tool, such as its browsers, for the versions that the install installed. qory takes
  // one install per repository, so they join its command. It returns undefined for no install.
  // Inputs that cannot be read exit 3 with the fix.
  function withFetch(install, inputs, top, env) {
    if (install === undefined) return undefined;
    const got = repositorySettings.fetch({ inputs, top, env });
    if (got.problem) throw new Missing(got.problem, got.more);
    return [install, ...got.fetch].join(' && ');
  }

  // folderSettings returns a function of the folder of a change request below top that returns
  // { install, minutes, targeted } of that folder: the install command of its entry in inputs,
  // the path of the run's inputs.json, with the fetch commands after it (withFetch), and its
  // full-suite and targeted-check limits, as run targeted --folder reads them (commands of
  // lib/repository-settings.cjs and limits of lib/limits.cjs, with folder). Inputs that cannot
  // be read exit 3 with the fix.
  function folderSettings(inputs, top, env) {
    return (folder) => {
      const limit = limits({ inputs, top, env, folder });
      if (limit.problem) throw new Missing(limit.problem, limit.more, limit.listed);
      const got = repositorySettings.commands({ inputs, top, env, folder });
      if (got.problem) throw new Missing(got.problem, got.more);
      return { install: withFetch(got.commands.install, inputs, top, env),
        minutes: limit.minutes.full_suite,
        targeted: limit.minutes.targeted_checks };
    };
  }

  // stepMinutes returns the minutes of the step of each check of data from steps, the steps of
  // a step manifest: those of the first step of the check's repository, as one limit holds for
  // each folder (writeManifest), with names as homesOf returns them.
  function stepMinutes(data, steps, names) {
    const keyOf = (check) => (check.repository === undefined ? ''
      : names.get(check.repository) || check.repository);
    const keys = data.checks.map((check) => (isObject(check) ? keyOf(check) : ''));
    return keys.map((key) => {
      const step = steps[keys.indexOf(key)];
      return isObject(step) ? step.minutes : undefined;
    });
  }

  // startOf returns the member start of a step manifest: the app that qory starts for the
  // steps, with the command of the serve row of commands, the port of address, the App
  // address of the plan (appPort of lib/plan.cjs), and the image resolver that resolve
  // returns, when it returns one. qory starts the app in a copy of the commit where no install
  // ran, so with install, the command of appInstall, the command installs first (afterInstall),
  // and minutes is limit.minutes, the full-suite limit, as for each install; else it is
  // limit.targeted, the targeted-check limit. It returns undefined for a plan with no serve
  // command: the check of a build plan requires the App address with one. The plan of the fast
  // track has no address, so its lock has no start.
  function startOf(commands, address, install, limit, resolve) {
    const row = lib.oneRow(commands, 'serve');
    if (!row || !row.command || !address) return undefined;
    return withResolve({ command: afterInstall(install, row.command),
      port: lib.appPort(address), minutes: install === undefined ? limit.targeted
        : limit.minutes }, resolve);
  }

  // installFirst returns the start of a command that runs install before a serve command. The
  // brackets keep a cd of the install out of the serve command. The line breaks end a comment of
  // the install, and keep apart the two brackets of an install that starts with one: bash reads
  // (( as arithmetic.
  const installFirst = (install) => `(\n${install}\n) && {\n`;

  // afterInstall returns serve, a command, after install, or serve alone with no install. The
  // braces make each part of serve, such as a second one after &, wait for the install.
  const afterInstall = (install, serve) => (install === undefined ? serve
    : `${installFirst(install)}${serve}\n}`);

  // staleStart reports whether data, the newest lock, has a start without the install command of
  // the run. Such a lock is older than that install, and the run locks again
  // (verbs/changes.cjs). Outside a run there is no install. verb is the command that a line
  // names.
  function staleStart(data, io, verb) {
    const start = isObject(data.step_manifest) ? data.step_manifest.start : undefined;
    if (!isObject(start) || !starts.runId(io, verb)) return false;
    const install = appInstall(starts.homeStart(io, undefined, undefined, verb).inputs, io.cwd,
      io.env);
    return install !== undefined && !start.command.startsWith(installFirst(install));
  }

  // withResolve returns app, a start without resolve, with the image resolver that resolve
  // returns as resolve, when it returns one.
  function withResolve(app, resolve) {
    const command = resolve();
    return command === undefined ? app : { ...app, resolve: command };
  }

  // resolverOf returns a function that returns the image resolver of the app of the run's
  // repository: the command of app-images.json of the one composed module of plugin, the
  // plugin folder, whose files has a file at the top folder of commit, the lock's commit, in
  // top, or undefined with none. The files come from commit, so that a change after the lock
  // changes no resolver. Two such modules exit 3.
  function resolverOf(plugin, top, commit, env) {
    return () => {
      const offers = lib.moduleRows(plugin, lib.APP_IMAGES_FILE);
      if (!offers.length) return undefined;
      const names = new Set(git.ok(Missing, top, ['ls-tree', '--name-only', '-z', commit],
        'Run the verb in the checkout of the work', { env }).split('\0'));
      const found = offers.filter((one) => one.rows.files.some((file) => names.has(file)));
      if (found.length > 1) {
        const file = found[0].rows.files.find((one) => names.has(one));
        throw new Missing(`Keep one module with app-images.json for ${short(file, 50)}.`,
          [`${found[0].name} and ${found[1].name} both match.`]);
      }
      return found.length ? found[0].rows.command : undefined;
    };
  }


  // realOf returns the path of rel below top as the file system names it: the real path of
  // the deepest entry of rel that exists, with the rest of rel after it, so that a link on the
  // path counts by where it leads.
  function realOf(top, rel) {
    const parts = rel.split('/');
    for (let count = parts.length; count >= 0; count -= 1) {
      try {
        return path.join(fs.realpathSync(path.join(top, ...parts.slice(0, count))),
          ...parts.slice(count));
      } catch {
        // The entry does not exist: try the folder above it.
      }
    }
    return path.join(top, rel);
  }

  // fitted returns the line that make returns for text, quoted by short and cut so that the
  // line has at most 100 characters.
  const fitted = (make, text) => make(short(text, Math.max(12, 98 - [...make('')].length)));

  // linkOn returns 'an absolute path' or 'nothing' for the first link on the path rel below
  // top whose target is an absolute path or does not exist, else null. qory stops a manifest
  // whose Result file has such a link on its path.
  function linkOn(top, rel) {
    const parts = rel.split('/');
    for (let count = 1; count <= parts.length; count += 1) {
      const at = path.join(top, ...parts.slice(0, count));
      try {
        if (!fs.lstatSync(at).isSymbolicLink()) continue;
      } catch {
        return null;
      }
      if (path.isAbsolute(fs.readlinkSync(at))) return 'an absolute path';
      try {
        fs.realpathSync(at);
      } catch {
        return 'nothing';
      }
    }
    return null;
  }

  // manifestProblem returns the first fault of manifest, the fix and the cause, or null: a
  // fault of the agreed schema, or of a rule that the schema cannot state: each id once, each
  // id of put_back.steps an id of steps, each read-only and kept path inside its repository
  // after links, no path with //, each Result file inside its repository after links and
  // outside each read-only path with no link to an absolute path or to nothing on its path,
  // and one base for each repository of put_back.folders. top is the real path of the
  // working folder, and homes the folder of each further repository below it, by its name.
  // A manifest with no put_back, or with a place of a repository that homes lacks, gets the
  // fix to lock again: the lock writes neither.
  // qory runs each step in a copy of the working folder, in the folder of the step's
  // repository, and the step's result_file is relative to that folder.
  // shortcut: minutes is not tested against the time limit of the run, which inputs.json does
  // not have; test it when qory writes that limit.
  function manifestProblem(manifest, top, homes) {
    const found = lib.schema.errors(lib.schema.load(SCHEMAS, 'step-manifest'), manifest,
      'the step manifest');
    if (found.length) return found[0].split('\n');
    const ids = manifest.steps.map((step) => step.id);
    const twice = ids.find((id, at) => ids.indexOf(id) !== at);
    if (twice !== undefined) {
      return ['Report to a member: the step manifest has a step id twice.',
        `The step id ${twice} is in the step manifest twice.`];
    }
    const put = manifest.put_back;
    if (!isObject(put)) {
      return [`${AGAIN}the step manifest has no put_back.`, 'qory runs the second run from ' +
        'put_back, which the lock writes.'];
    }
    // The agreed schema allows a path with //, and the lock writes each path normalized.
    const doubled = [...manifest.steps.flatMap((step) => [step.result_file,
      ...step.read_only.map((one) => one.path)]), ...put.folders.map((one) => one.path),
    ...put.keep.map((one) => one.path)].find((one) => one.includes('//'));
    if (doubled !== undefined) {
      return [`${AGAIN}the step manifest has a path with //.`, `${doubled} has //, and the ` +
        'lock lists each path in one spelling.'];
    }
    const unknown = put.steps.find((id) => !ids.includes(id));
    if (unknown !== undefined) {
      return ['Report to a member: the step manifest runs a step again that it does not have.',
        `put_back.steps has ${unknown}, and steps has no such id.`];
    }
    const named = (one) => (one.repository === undefined ? 'the run\'s repository'
      : one.repository);
    const readOnly = manifest.steps.flatMap((step) => step.read_only);
    // realPlace returns the real path of one, a place of the manifest, or null when one is
    // outside its repository after links.
    const realPlace = (one) => {
      const root = one.repository === undefined ? top : path.join(top, homes.get(one.repository));
      const real = realOf(top, path.relative(top, path.join(root, one.path)));
      return inside(real, realOf(top, path.relative(top, root))) ? real : null;
    };
    const stranger = manifest.steps.find((step) => step.repository !== undefined &&
      !homes.has(step.repository));
    if (stranger) {
      return [`${AGAIN}the step manifest has a repository with no locked file.`,
        `Step ${stranger.id} runs in ${stranger.repository}, and no locked file has that ` +
        'repository.'];
    }
    for (const one of [...readOnly, ...put.keep]) {
      if (one.repository !== undefined && !homes.has(one.repository)) {
        return [`${AGAIN}the step manifest has a repository with no locked file.`,
          `${one.path} is a path of ${one.repository}, and no locked file has that repository.`];
      }
      if (realPlace(one) === null) {
        return [fitted((shown) => `Replace the link on the path of ${shown} with a folder of ` +
          `${short(named(one), 30)}.`, one.path), `${one.path} leads outside ${named(one)}.`];
      }
    }
    // Each Result file is relative to the folder of its step's repository, where qory runs the
    // step.
    const files = once(manifest.steps.map((step) => ({ ...(step.repository === undefined ? {}
      : { repository: step.repository }), path: step.result_file })));
    for (const one of files) {
      const file = one.path;
      const home = one.repository === undefined ? '' : homes.get(one.repository);
      const link = linkOn(top, path.posix.join(home || '.', file));
      if (link) {
        return [fitted((shown) => `Replace the link on the path of ${shown} with a folder of ` +
          'the checkout.', file), `${file} has a link to ${link} on its path.`];
      }
      const real = realOf(top, path.posix.join(home || '.', file));
      if (!inside(real, home ? realOf(top, home) : top)) {
        return [fitted((shown) => `Replace the link on the path of ${shown} with a folder of ` +
          'the checkout.', file), `${file} leads outside ${home ? one.repository
          : 'the working folder'}.`];
      }
      const locked = readOnly.find((entry) => {
        const place = realPlace(entry);
        return real === place || inside(real, place);
      });
      if (locked) {
        return ['Set the Result file of targeted in the build plan to a path outside the ' +
          'locked files, then push it.', `${file} is the locked file ${locked.path} of ` +
          `${named(locked)}, which is read-only in the step container.`];
      }
    }
    const listed = put.base.map((one) => one.repository);
    for (const repository of new Set(put.folders.map((one) => one.repository))) {
      const count = listed.filter((one) => one === repository).length;
      if (count !== 1) {
        return ['Report to a member: the step manifest has no single base of each repository.',
          `put_back.base has ${count} entries for ${named({ repository })}.`];
      }
    }
    return null;
  }

  // REPOSITORY is the form of a `repository` in the lock schema: parts of letters, digits and
  // . _ -, none of them . or ..
  const REPOSITORY = /^(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;

  // ready reports whether data, a draft that lockedFiles reads, has the members that the step
  // manifest copies in the form of the lock schema: a commit, the criterion and command of each
  // check, and each `repository`. Else the check of the draft reports them, and the lock
  // writes no step manifest.
  const ready = (data) => typeof data.commit === 'string' && FULL.test(data.commit) &&
    data.checks.every((check) => typeof check.criterion === 'string' &&
      /^ac-[1-9][0-9]{0,3}$/.test(check.criterion) && typeof check.command === 'string') &&
    data.checks.every((entry) => entry.repository === undefined ||
      REPOSITORY.test(entry.repository));

  // homesOf returns { homes, names, blocked }: the folder of each repository of data other
  // than the run's below the working folder, a folder of a change request or a further
  // repository, by its name as lockedFiles gives it: the folder's name, or the path as
  // QORY_RUN_REPOSITORIES writes it; names, that name by the `repository` of the lock; and
  // whether lockedFiles stops on a file, such as one whose `repository` is the run's
  // repository. Outside a run the name is the `repository` of the lock. qory is the one of
  // lockedFiles.
  function homesOf(data, env, verb, io, qory = undefined) {
    const homes = new Map();
    const names = new Map();
    const files = lockedFiles(data, env, verb, io, qory) || [];
    for (const file of files.filter((one) => one.name !== undefined)) {
      homes.set(file.name, file.folder);
      names.set(file.entry.repository, file.name);
    }
    return { homes, names, blocked: files.some((file) => file.problem !== undefined) };
  }

  // planInputs returns { results, cells } of plan, build-plan version number as planAt
  // returns it, for the checks of data: results[i] is the Result file of the targeted row of
  // checks[i] (rowOf), relative to the folder of the check's repository, which is top for the
  // run's repository and below top for another, by homes and names as homesOf returns them;
  // cells has the paths of every Files cell from top. A path that
  // no row or two rows match, or that the lock cannot put in a shell command, and a row with
  // no Result file, exit 3 with the fix. lock finds the paths first, in fillLock, as findings.
  function planInputs(plan, number, data, top, homes, names) {
    const table = { version: number, commands: plan.commands, text: plan.text, fast: plan.fast };
    const results = data.checks.map((check) => {
      const name = check.repository === undefined ? undefined
        : names.get(check.repository) || check.repository;
      const home = name === undefined || !homes.has(name) ? '' : homes.get(name);
      const got = rowOf(table, check, home);
      if (got.problem) throw new Missing(got.problem[0], got.problem.slice(1));
      const root = home ? path.join(top, home) : top;
      const file = got.row.resultFile && runner.relative(root, got.row.resultFile);
      if (!file) {
        throw new Missing(`Set the Result file of targeted in the ${plan.fast ? 'proposal'
          : 'build plan'} to a path in the checkout, then push it.`, [`Row ${got.row.row} of ` +
          `targeted in ${plan.fast ? 'the approved proposal'
            : `build-plan version ${num(number)}`} has none, and the step manifest of the ` +
          'lock needs it.']);
      }
      return file;
    });
    // The Files of a row of another folder are paths of that folder: the ones of a folder of a
    // change request that a check of data lies in go below its folder, and a row of another
    // folder keeps nothing.
    const byName = new Map([...homes].filter(([, folder]) => folder.startsWith(`${FOLDERS}/`)));
    const cells = plan.deliverables.flatMap((one) => {
      if (!one.folder || one.folder === '.') return one.paths;
      const home = byName.get(one.folder);
      return home ? one.paths.map((cell) => `${home}/${cell}`) : [];
    });
    return { results, cells };
  }

  // writeManifest returns the step manifest of data, a draft whose build_plan is version
  // number of store, whose index.json lists sha256 for its file, from the working folder of
  // io. start is the start of the run, as readStart returns it, and inputs the path of its
  // inputs.json, undefined outside a run. The base of a further repository is its commit in
  // start.commits, and the base of the folder of a change request its head: the writer committed
  // the check there in this session, after the start. Each step has the targeted-check limit of
  // its check's folder. install is the one of installsOf, with the full-suite limit and the
  // install command of inputs, and those of the entry of each folder of a change request. start
  // is the app of the plan's serve row (startOf), with the install command and the limits of the
  // run's repository. With start and a counted version of the demo scenarios in store, the manifest
  // has the step film (filmed), with the full-suite limit and the highlight of inputs, Qory
  // Apiary's colour of the click rings, which the step cannot read. A plan whose bytes have
  // another SHA-256, and a manifest with a fault, exit 3 with its fix.
  function writeManifest(data, io, store, number, sha256, start, inputs, fast = null) {
    const top = fs.realpathSync(io.cwd);
    // recordPlan took number from newestPulled, which read this version's file in store.
    const plan = fast || lib.planAt(store, io, number);
    if (!fast && plan.sha256 !== sha256) {
      throw new Missing(`Report to a member: the bytes of build-plan version ${num(number)} ` +
        'differ from index.json.', [`Its build-plan.md has the SHA-256 ` +
        `${plan.sha256.slice(0, 12)}, and index.json lists ${sha256.slice(0, 12)}.`]);
    }
    const { homes, names } = homesOf(data, io.env || {}, 'lock', io);
    const { results, cells } = planInputs(plan, number, data, top, homes, names);
    const limit = limits({ inputs, top, env: io.env });
    if (limit.problem) throw new Missing(limit.problem, limit.more, limit.listed);
    const folders = folderSettings(inputs, top, io.env);
    // Each check runs with the targeted-check limit of its folder, as run targeted --folder.
    const minutes = data.checks.map((check) => {
      const name = check.repository === undefined ? undefined
        : names.get(check.repository) || check.repository;
      const home = name === undefined ? undefined : homes.get(name);
      return home && home.startsWith(`${FOLDERS}/`) ? folders(home).targeted
        : limit.minutes.targeted_checks;
    });
    const bases = new Map();
    for (const [repository, folder] of homes) {
      if (!start.commits) {
        throw new Missing(`Lock the checks of ${short(repository, 40)} in a run.`,
          ['Outside a run its start commit is unknown, and the step manifest needs it.']);
      }
      if (folder.startsWith(`${FOLDERS}/`)) {
        const head = git.head(starts.folderTop(io, top, folder), io.env);
        if (!head) {
          throw new Missing(fitted((shown) => `Commit the checks of ${shown}, then lock again.`,
            repository), [`${folder} has no commit.`]);
        }
        bases.set(repository, head);
        continue;
      }
      const at = realOf(top, folder);
      const commits = [...new Set(start.commits.filter((one) => realOf(one.path, '') === at)
        .map((one) => one.commit))];
      if (commits.length !== 1) {
        throw new Missing(fitted((shown) => 'Report to a member: inputs.json lists no single ' +
          `start commit of ${shown}.`, repository), [`qory.start_commits has ${commits.length
          ? 'two commits' : 'no entry'} for ${folder}.`]);
      }
      bases.set(repository, startIn(io, at, commits[0]));
    }
    const manifest = manifestOf(data, { results, cells, homes, bases, names, minutes });
    const install = installsOf(manifest.put_back.base, { homes,
      minutes: limit.minutes.full_suite, install: installOf(inputs, top, io.env), folders });
    if (install.length) manifest.install = install;
    const app = startOf(plan.commands, plan.address, appInstall(inputs, top, io.env),
      { minutes: limit.minutes.full_suite, targeted: limit.minutes.targeted_checks },
      resolverOf(io.plugin, top, data.commit, io.env));
    if (app) manifest.start = app;
    // With demo scenarios in Build, the step film films them against the app, with the
    // full-suite limit, as each install has.
    if (app && new Context(store, 'check', io.home).counted('demo-scenarios') !== null) {
      Object.assign(manifest, filmed(manifest, limit.minutes.full_suite,
        inputsHighlight(inputs, top, io.env)));
    }
    const problem = manifestProblem(manifest, top, homes);
    if (problem) throw new Missing(problem[0], problem.slice(1));
    return manifest;
  }

  // startIn returns commit, a start commit of the checkout at top, as startIn of lib/start.cjs
  // takes it, or commit itself where that has none.
  const startIn = (io, top, commit) =>
    starts.startIn(io, top, commit, git.head(top, io.env)) || commit;

  // recordPlan sets build_plan of data, the draft of the lock, to { version, sha256 }: the
  // newest build-plan version N that a store has pulled, and the SHA-256 of its file that
  // index.json of that store lists, and step_manifest to the manifest of writeManifest. In a
  // run, whose inputs.json in the harness home has qory.run_id (runId of lib/start.cjs), the
  // store is the folder of qory.start_artifacts in that file (homeStart), which qory pulled at
  // the start, so that an index.json that an agent rewrites
  // in the artifact folder root counts for nothing; outside a run it is root. A run whose
  // start_artifacts is "", or a store with no build plan, exits 3: the step manifest needs
  // the plan. put_back.keep of the step manifest has the files and folders that the Files
  // cells of version N name, which qory's second run in Verify keeps.
  function recordPlan(data, root, io) {
    if (!isObject(data)) return;
    delete data.build_plan;
    delete data.step_manifest;
    let store = root;
    let start = { commits: null, artifacts: null };
    let inputs;
    if (starts.runId(io, 'lock')) {
      ({ start, inputs } = starts.homeStart(io, undefined, undefined, 'lock'));
      store = start.artifacts;
      // No later session has a commit that this one took out, so the lock never records it. HEAD
      // has the checks, which the merge base can lack.
      const top = realOf(io.cwd, '');
      const first = startIn(io, top, data.start_commit);
      if (first !== data.start_commit) data.start_commit = first;
      if (startIn(io, top, data.commit) !== data.commit) data.commit = git.head(top, io.env);
    }
    const number = store === null ? null : lib.newestPulled(store, io);
    // On the fast track the checks follow the approved proposal: the lock records no build
    // plan, and the step manifest comes from the proposal's commands.
    const fast = number === null && store !== null
      ? lib.fastPlan(new Context(store, 'check', io.home), start.track) : null;
    if (fast) {
      if (data.checks.length && ready(data)) {
        data.step_manifest = writeManifest(data, io, store, null, null, start, inputs, fast);
      }
      return;
    }
    if (number === null) {
      throw new Missing('Push a build plan, then lock the checks in a new run.',
        ['The lock reads the Result file and the Files of the build plan that the run pulled ' +
        'at its start, and it pulled none.']);
    }
    const sha256 = lib.planHash(store, io, number);
    if (sha256 === null) {
      throw new Missing(`Report to a member: index.json lists build-plan version ${num(number)} ` +
        'with no SHA-256.', ['The lock records the SHA-256 of the build plan that its step ' +
        'manifest comes from.']);
    }
    data.build_plan = { version: number, sha256 };
    if (data.checks.length && ready(data)) {
      data.step_manifest = writeManifest(data, io, store, number, sha256, start, inputs);
    }
  }

  // firstDifference returns the JSON pointer of the first member where value and wanted differ,
  // or null when they are equal.
  function firstDifference(value, wanted, at = '') {
    if (isDeepStrictEqual(value, wanted)) return null;
    const both = (one) => one !== null && typeof one === 'object';
    if (!both(value) || !both(wanted) || Array.isArray(value) !== Array.isArray(wanted)) {
      return at;
    }
    const keys = [...new Set([...Object.keys(wanted), ...Object.keys(value)])];
    for (const key of keys) {
      const found = firstDifference(value[key], wanted[key], `${at}/${key}`);
      if (found !== null) return found;
    }
    return at;
  }

  // valueAt returns the member of value at the JSON pointer at.
  const valueAt = (value, at) => at.split('/').slice(1)
    .reduce((node, key) => (node !== null && typeof node === 'object' ? node[key] : undefined),
      value);

  // planOf returns build-plan version number as planAt returns it, or null when its folder
  // lacks it: the folder of qory.start_artifacts in a run, which qory pulled at the start and
  // no agent writes, and the artifact folder outside a run.
  function planOf(io, number) {
    if (!starts.runId(io, 'lock --verify')) return lib.planAt(lib.artifactFolder(io), io, number);
    const { start } = starts.homeStart(io, undefined, undefined, 'lock --verify');
    if (start.artifacts === null) return null;
    const pinned = starts.planIo(io, undefined, start);
    return lib.planAt(lib.artifactFolder(pinned), pinned, number);
  }

  // fastOf returns the plan of the fast track (fastPlan of lib/plan.cjs) from the approved
  // proposal where planOf reads a build plan: the folder of qory.start_artifacts in a run,
  // which no agent writes, and store, the folder of the lock, outside a run.
  function fastOf(io, store) {
    const track = starts.runTrack(io, 'lock --verify');
    let folder = store;
    if (starts.runId(io, 'lock --verify')) {
      const { start } = starts.homeStart(io, undefined, undefined, 'lock --verify');
      if (start.artifacts === null) return null;
      folder = lib.artifactFolder(starts.planIo(io, undefined, start));
    }
    return lib.fastPlan(new Context(folder, 'check', io.home), track);
  }

  // verifyManifest returns the findings of lock --verify on step_manifest of data, the stored
  // lock: none when it passes the schema and the rules of manifestProblem, and is what
  // manifestOf computes from data, with the minutes and the bases of further repositories
  // that the manifest has. With fast, the plan of the fast track (fastPlan of lib/plan.cjs),
  // the lock records no build plan, and the Result files come from fast. Those come from the
  // run that made the lock: the minutes must be 1 to MOST, the base of the run's repository
  // must be the lock's commit, and each further
  // base an ancestor of that repository's HEAD; the base of a folder of a change request must
  // also hold each locked file of that folder. The Result file of each step and keep come
  // from the build-plan version that data records, in qory.start_artifacts in a run and in
  // the artifact folder outside one, whose bytes must have the SHA-256 that data records.
  // Where that version is absent, as in a Verify whose start pulled no build plan, they are
  // taken from the manifest as written, when they pass the rules that need no plan: each
  // Result file lies in its repository and outside the locked files (manifestProblem), each
  // step's command is its check's command, and each kept file lies in a folder of
  // put_back.folders and is no locked file. qory runs the lock that source.json of the step
  // results names. install is the one of installsOf, with commands.install of qory.commands
  // in the inputs.json of the run, or of the entry of a folder, and qory.fetch after it
  // (withFetch), and none outside a run, and the full-suite limit as its minutes (settingsOf).
  // start is the app of the plan's serve row (startOf), with the serve command alone for a lock
  // that has it so, and without the plan the start of the manifest. With start, a manifest
  // with a step film gets filmed with its minutes: only that step may have harness or
  // variables.
  // Inputs that cannot be read give their finding ahead of those on put_back.keep, on a
  // manifest that differs from the lock, and on the history of a repository.
  function verifyManifest(data, io, fast = null) {
    const stored = data.step_manifest;
    // A file that lockedFiles stops on has its finding, and the manifest adds nothing to it.
    const { homes, names, blocked } = homesOf(data, io.env || {}, 'lock --verify', io);
    if (blocked) return [];
    const top = fs.realpathSync(io.cwd);
    const problem = manifestProblem(stored, top, homes);
    if (problem) {
      return [problem[0].startsWith(AGAIN) ? problem
        : [`${AGAIN}the step manifest breaks a rule that qory checks.`, ...problem]];
    }
    const minutes = stepMinutes(data, stored.steps, names);
    const most = [...minutes, (filmStep(stored) || {}).minutes].find((one) => one > MOST);
    if (most !== undefined) {
      return [[`${AGAIN}the steps of the step manifest have ${most} minutes.`,
        `A step runs for 1 to ${MOST} minutes.`]];
    }
    const listed = stored.put_back.base;
    const runBase = listed.find((one) => one.repository === undefined);
    if (runBase && runBase.commit !== data.commit) {
      return [[`${AGAIN}the base of the run's repository is not the lock's commit.`,
        `The step manifest has ${lib.schema.shown(runBase.commit)}, and the lock has ` +
        `${lib.schema.shown(data.commit)}.`]];
    }
    const bases = new Map(listed.filter((one) => one.repository !== undefined)
      .map((one) => [one.repository, one.commit]));
    const number = fast ? null : data.build_plan.version;
    const plan = fast || planOf(io, number);
    if (plan && !fast && plan.sha256 !== data.build_plan.sha256) {
      return [[`Report to a member: the bytes of build-plan version ${num(number)} differ ` +
        'from the lock.', `Its build-plan.md has the SHA-256 ${plan.sha256.slice(0, 12)}, and ` +
        `the lock records ${lib.schema.shown(data.build_plan.sha256)}.`]];
    }
    // Without the plan, each step keeps the Result file that the manifest has: the rules of
    // manifestProblem hold it inside its repository and outside the locked files.
    const { results, cells } = plan ? planInputs(plan, number, data, top, homes, names)
      : { results: data.checks.map((check, place) => (isObject(stored.steps[place])
        ? stored.steps[place].result_file : null)), cells: [] };
    const wanted = manifestOf(data, { results, cells, minutes, homes, bases, names });
    // descends returns the finding of each further repository whose HEAD does not descend
    // from its base in the step manifest.
    const descends = () => {
      const findings = [];
      for (const [repository, commit] of bases) {
        const folder = path.join(top, homes.get(repository));
        const head = git.head(folder, io.env);
        // The schema of manifestProblem lets only a full commit reach git, no name or option.
        if (!head || git.git(folder, ['merge-base', '--is-ancestor', commit, head],
          { env: io.env }).status !== 0) {
          findings.push([`Restore the history of ${short(repository, 40)} on its HEAD, then ` +
            'verify again.', `HEAD of ${repository} does not descend from ` +
            `${commit.slice(0, 12)}, its base in the step manifest.`]);
        }
      }
      return findings;
    };
    try {
      const settings = settingsOf(io, top);
      const { minutes: full, inputs } = settings;
      const install = installsOf(wanted.put_back.base, { homes, minutes: full,
        install: installOf(inputs, top, io.env), folders: folderSettings(inputs, top, io.env) });
      if (install.length) wanted.install = install;
      // start keeps the minutes of the manifest, as each step does, and without the plan its
      // command and port as written.
      // shortcut: a start with the serve command alone passes although the run has an install:
      // Verify must verify a lock from before that install, so that its findings send the work
      // item to Build, which locks again (staleStart). Replace it when no such lock is left.
      const resolve = resolverOf(io.plugin, top, data.commit, io.env);
      const written = isObject(stored.start) ? stored.start : undefined;
      let app;
      if (plan) {
        app = startOf(plan.commands, plan.address, appInstall(inputs, top, io.env), settings,
          resolve);
        if (app && written) {
          app.minutes = written.minutes;
          const serve = lib.oneRow(plan.commands, 'serve').command;
          if (written.command === serve) app.command = serve;
        }
      } else if (written) {
        const { resolve: _, ...rest } = written;
        app = withResolve(rest, resolve);
      }
      if (app) wanted.start = app;
      const film = filmStep(stored);
      if (app && film) {
        Object.assign(wanted, filmed(wanted, film.minutes, commandHighlight(film.command)));
      }
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return [[error.message, ...error.more]];
    }
    if (!plan) {
      const lockedKeys = new Set(wanted.steps[0].read_only.map(placeKey));
      const named = (one) => (one.repository === undefined ? 'the run\'s repository'
        : one.repository);
      for (const one of stored.put_back.keep) {
        if (lockedKeys.has(placeKey(one))) {
          return [[`${AGAIN}put_back.keep of the step manifest has a locked file.`,
            `${one.path} of ${named(one)} is a locked file, which the lock keeps read-only.`]];
        }
        if (!inFolders(one, wanted.put_back.folders)) {
          return [[`${AGAIN}put_back.keep of the step manifest has a path of no check folder.`,
            `${one.path} of ${named(one)} lies in no folder of put_back.folders.`]];
        }
      }
      wanted.put_back.keep = stored.put_back.keep;
    }
    const at = firstDifference(stored, wanted);
    if (at !== null) {
      return [[`${AGAIN}the step manifest differs from the lock.`, `${at || 'The manifest'} is ` +
        `${lib.schema.shown(valueAt(stored, at) ?? null, 80)}, and the lock ` +
        `${plan ? `and build-plan version ${num(number)} give` : 'gives'} ` +
        `${lib.schema.shown(valueAt(wanted, at) ?? null, 80)}.`]];
    }
    const history = descends();
    if (history.length) return history;
    // qory runs the check of a folder of a change request on the base of that folder, so the
    // base must hold each locked file of the folder with its sha256: lock records the head of
    // the folder, where the writer committed the checks.
    for (const [repository, commit] of bases) {
      const home = homes.get(repository);
      if (!home || !home.startsWith(`${FOLDERS}/`)) continue;
      for (const check of data.checks) {
        if (!isObject(check) || (names.get(check.repository) || check.repository) !== repository) {
          continue;
        }
        const shown = git.git(path.join(top, home), ['cat-file', 'blob',
          `${commit}:${path.posix.normalize(check.path)}`], { env: io.env, raw: true });
        const hash = shown.error || shown.status !== 0 ? null
          : crypto.createHash('sha256').update(shown.stdout).digest('hex');
        if (hash !== check.sha256) {
          return [[`${AGAIN}the base of ${repository} lacks a locked check.`,
            `${short(check.path, 50)} at ${commit.slice(0, 12)}, the base of ${repository} in ` +
            'the step manifest, is not the file that the lock records.']];
        }
      }
    }
    return [];
  }

  // settingsOf returns { minutes, targeted, inputs } of what lock --verify computes: the
  // full-suite limit of the install and the targeted-check limit, for startOf, of the settings of
  // the inputs.json of the run (homeStart of lib/start.cjs), or of the harness report of top
  // outside a run, as lock writes them, and inputs, the path of that inputs.json, or undefined
  // outside a run. Limits of another form exit 3 with the fix.
  function settingsOf(io, top) {
    const inputs = starts.runId(io, 'lock --verify')
      ? starts.homeStart(io, undefined, undefined, 'lock --verify').inputs : undefined;
    const limit = limits({ inputs, top, env: io.env });
    if (limit.problem) throw new Missing(limit.problem, limit.more, limit.listed);
    return { minutes: limit.minutes.full_suite, targeted: limit.minutes.targeted_checks,
      inputs };
  }

  // verifyPlan returns the findings of lock --verify on build_plan and step_manifest of data,
  // the stored lock: a build-plan version that index.json of store lists with another SHA-256
  // than data records, or that it does not list as one that counts, else the findings of
  // verifyManifest. In a session with qory.step_results, as in Verify, a version that
  // index.json does not list is no finding: qory may write no build plan in the index.json of
  // Verify, and verifyManifest then reads the manifest as written.
  function verifyPlan(data, store, io) {
    // With no check, as when the last criterion with the check Tests is removed, no step runs.
    if (isObject(data) && Array.isArray(data.checks) && !data.checks.length) return [];
    const number = isObject(data) && isObject(data.build_plan) ? data.build_plan.version : null;
    // On the fast track the lock records no build plan, and its manifest comes from the
    // commands of the approved proposal.
    const fast = isObject(data) && data.build_plan === undefined && store
      ? fastOf(io, store) : null;
    if (fast) return verifyManifest(data, io, fast);
    if (!Number.isInteger(number)) {
      return [[`${AGAIN}the lock records no build plan.`, 'The step manifest of the lock ' +
        'comes from the Result file and the Files of that plan.']];
    }
    if (lib.planListed(store, io, number)) {
      const listed = lib.planHash(store, io, number);
      if (listed !== data.build_plan.sha256) {
        return [[`${AGAIN}index.json lists another SHA-256 of build-plan version ` +
          `${num(number)}.`, `index.json lists ${listed ? listed.slice(0, 12) : 'none'}, and the ` +
          `lock records ${lib.schema.shown(data.build_plan.sha256)}.`]];
      }
      return verifyManifest(data, io);
    }
    const session = starts.sessionOf(io, 'lock --verify');
    if (session && session.folder) return verifyManifest(data, io);
    return [[`${AGAIN}the store has no build-plan version ${num(number)}, which ` +
      'the lock records.', `index.json lists no build-plan version ${num(number)} that a run ` +
      'wrote and that was not cancelled.']];
  }

  // relocks reports whether newer, an entry of index.json of the lock in context, locks the
  // same criteria version as older, an earlier entry, and a run of write-acceptance-checks
  // wrote it: a lock that the run made again by itself (selfRelock), which counts with no
  // approval of its own, so lock --verify takes it in place of older (counted of the core
  // lock). qory runs the newest such lock of the approved criteria version, and only a version
  // whose writer is a run of the workflow that pushed_by of the stack names (qory
  // cmd/steplock.go, pinnedLock). A lock that a person stored, or a lock of another criteria
  // version, still needs its approval. Each document is read from the folder of context, or
  // else pulled with io, and must have the SHA-256 that index.json lists: a document that
  // cannot be read so locks nothing.
  function relocks(io, context, older, newer) {
    if (!isObject(older) || !isObject(newer) || !Number.isInteger(older.number) ||
      !Number.isInteger(newer.number) || newer.number <= older.number) return false;
    if (!isObject(newer.writer) || newer.writer.kind !== 'run' ||
      newer.writer.workflow !== PUSHED_BY) return false;
    const criteriaOf = (version) => {
      const listed = Array.isArray(version.files) ? version.files.find((one) =>
        isObject(one) && one.filename === FILE) : null;
      if (!listed || typeof listed.sha256 !== 'string') return null;
      const at = (folder) => path.join(folder, 'acceptance-lock', 'main', `v${version.number}`,
        FILE);
      let file = at(context.root);
      const matches = (where) => {
        try {
          const bytes = fs.readFileSync(where);
          return crypto.createHash('sha256').update(bytes).digest('hex') ===
            listed.sha256.toLowerCase() ? bytes : null;
        } catch {
          return null;
        }
      };
      let bytes = !fs.existsSync(file) || fs.lstatSync(file).isSymbolicLink() ? null
        : matches(file);
      if (bytes === null && starts.runId(io, 'lock --verify')) {
        file = at(lockReader.pull(io, 'acceptance-lock', version.number, 'verify'));
        bytes = fs.existsSync(file) && !fs.lstatSync(file).isSymbolicLink() ? matches(file)
          : null;
      }
      if (bytes === null) return null;
      try {
        const doc = JSON.parse(bytes.toString('utf8'));
        // A lock that the schema refuses locks nothing, so no lock rides on its approval.
        return isObject(doc) && isObject(doc.criteria) &&
          Number.isInteger(doc.criteria.version) && lib.lockCounts(doc)
          ? doc.criteria.version : null;
      } catch {
        return null;
      }
    };
    const was = criteriaOf(older);
    return was !== null && was === criteriaOf(newer);
  }

  // pinnedSource returns { version, sha256 } of the lock that qory ran before a session whose
  // $QORY_HARNESS_HOME/inputs.json has qory.step_results, as Verify's has, from source.json of
  // those results, else null. qory picks that version by the pin rule of the stack
  // (pinnedLock of qory cmd/steplock.go), so the harness reads the version that qory ran
  // rather than apply the rule again. verb is the command that a line names.
  function pinnedSource(io, verb) {
    const session = starts.sessionOf(io, verb === 'verify' ? 'lock --verify' : verb);
    return session && session.folder ? secondRuns.sourceOf(session.folder, 'acceptance-lock',
      FILE) : null;
  }

  // targetOf returns { number, live } of the criteria version that criteriaTarget returns, with
  // live the map of each live criterion by id to { hash, tests }, or null when no version is
  // approved, the version has no file, or no criterion. In a run, a pull writes index.json and
  // the folder of its type, and the folders of earlier pulls and of agents stay. So it pulls
  // the target version by number. The Context reads only the versions that these pulls
  // returned (context.pulled), and in them only the files that index.json lists, never a
  // folder on disk. A pull that fails throws. Outside a run, the artifact folder is the
  // store.
  function targetOf(io) {
    const inRun = Boolean(starts.runId(io, 'lock'));
    const pulled = new Set();
    const pull = (type, number) => {
      const dir = lockReader.pull(io, type, number, 'write');
      if (number !== null) pulled.add(`${type}/main/${number}`);
      return dir;
    };
    let store = inRun ? pull('acceptance-criteria', null) : artifactFolder(io);
    const read = () => {
      const context = new Context(store, 'check', io.home);
      if (inRun) context.pulled = pulled;
      return context;
    };
    const number = criteriaTarget(read(), 'the lock');
    if (number === null) return null;
    if (inRun && !pulled.has(`acceptance-criteria/main/${number}`)) {
      store = pull('acceptance-criteria', number);
    }
    const context = read();
    // The pull of the target wrote index.json again: a target that moved lifts nothing.
    if (inRun && criteriaTarget(context, 'the lock') !== number) {
      throw new Missing('Run `qory artifact pull acceptance-criteria`, then write again.\n' +
        'index.json changed during the pulls.');
    }
    const file = criteriaFile(context, number);
    if (file === null) return null;
    const text = readFile(file, `acceptance-criteria version ${number}`).replace(/\r\n?/g, '\n');
    if (!criteria(text).length) return null;
    return { number, live: new Map(liveIn(text).filter((one) => one.id !== '')
      .map((one) => [one.id, { hash: criterionHash(one), tests: one.check === 'Tests' }])) };
  }

  // cachedTarget returns what targetOf returns, through the entry lift of the cache of the
  // lock in a run, as lockReader.cached reads it: only a push changes what its pulls read, and
  // each push of the run sets the cache anew.
  function cachedTarget(io) {
    return lockReader.cached(io, 'lift', () => targetOf(io), 'lock', {
      keep: (target) => (target === null ? null : { number: target.number,
        live: [...target.live] }),
      load: (kept) => (kept === null ? null : { number: kept.number, live: new Map(kept.live) }),
    });
  }

  // writable returns the files that the agent may write although the lock lists them: the `file`
  // of the entries of checks that lockedFiles lists, each { file, criterion, hash, version }
  // as lockedFiles makes it (`criterion` is the id of the criterion of the check, `hash` its
  // criterion_sha256 and `version` the criteria version that the lock locks).
  // io is the io of checks.cjs, and data the data of the lock. The agent must be the writer of
  // the checks, never a developer. Every file is writable when HEAD does not descend from the
  // commit of the lock, as changes then counts the lock as none. Otherwise a file is writable
  // when each entry at that file is a check of a
  // criterion that the run's cause names (lib/rewrites.cjs, the records of the session in the
  // artifact folder), or, when the criteria version that criteriaTarget returns is newer than
  // the locked one, a check of a criterion whose hash in that version is not the hash of the
  // lock, or that the version does not have, and that the version plans as Tests when it has
  // it. Any other criterion is unchanged, so its file stays locked, and so does
  // a file with an entry of such a criterion, and every file of no cause when the
  // version cannot be read. fold is the form of a path that the guard compares.
  // shortcut: the guard has no source for the name of the workflow, so this keys on the agent
  // of the role check-writer, as roles.json binds it: the writer of the checks starts only in
  // write-acceptance-checks; replace it when the input of a call has the workflow.
  // shortcut: outside a run, the lift reads the artifact folder, which an agent can write;
  // replace it when the guard reads a store that no agent call can write.
  // shortcut: a pull returns files, and an agent call that rewrites one of them after the pull
  // and before the read is not stopped; replace it when the read checks each file against the
  // SHA-256 of index.json or the pulls make a folder that no agent call can write.
  // shortcut: a forged .qory/build/changes.json can steer what plan-implementation plans, and the
  // guard no longer reads it; keptFiles and lock --verify reject a wrong result, replace it
  // when the record is written where no agent call can write.
  function writable({ io, agent, checks, fold, data }) {
    if (!Array.isArray(checks) || !checks.length) return [];
    if (agent !== agentOf(homeOf(io.plugin), WRITER_ROLE, WRITER)) return [];
    // A lock whose commit HEAD does not descend from counts as none, as for the verb changes:
    // the writer may write each of its files.
    if (isObject(data) && !git.descends(io.cwd, io.env, data.commit, git.head(io.cwd, io.env))) {
      return [...new Set(checks.map((one) => one.file))];
    }
    let cause;
    try {
      cause = rewrites.causes(artifactFolder(io), io.env);
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      cause = new Set();
    }
    let target;
    const HASH = /^[0-9a-f]{64}$/;
    const changed = (one) => {
      if (typeof one.criterion === 'string' && cause.has(one.criterion)) return true;
      if (target === undefined) target = cachedTarget(io);
      if (target === null || typeof one.criterion !== 'string' || !HASH.test(one.hash || '') ||
        !Number.isInteger(one.version) || target.number <= one.version) return false;
      const now = target.live.get(one.criterion);
      return now === undefined || (now.tests && now.hash !== one.hash);
    };
    return [...new Set(checks.map((one) => one.file))].filter((file) => checks
      .filter((one) => fold(one.file) === fold(file)).every(changed));
  }

  // The word of the verb that writes the record, in a shell command of an agent.
  // shortcut: this reads the text of the command, so a command that builds the verb from parts
  // is not found; replace it when the verb itself exits 3 for a call from an agent.
  const CHANGES_VERB = /checks\.cjs["']?\s+["']?changes(?![\w-])/;

  // refused returns the start of the reason that the guard gives for a shell command, else
  // null: for an agent that runs the verb changes, which only the main session runs, and for a
  // call that changeRefused of lib/change-commands.cjs denies. The guard passes main, true for
  // the main session, and the agent, io and words that changeRefused reads.
  function refused(call) {
    if (!call.main && CHANGES_VERB.test(String(call.command))) {
      return 'Run checks.cjs changes in the main session, not in an agent.\n' +
        'The verb writes .qory/build/changes.json, which the check of a build plan reads. ';
    }
    return changeRefused(call);
  }

  return {
    type: 'acceptance-lock',
    main: FILE,
    words: 'acceptance lock',
    reviewer: null,
    check: acceptanceLock,
    lock: { files: lockedFiles, folder: lockFolder, record: recordPlan, verify: verifyPlan,
      fill: fillLock, gate, writable, refused, source: pinnedSource, relocks, staleStart,
      counts: lib.lockCounts },
    // The step manifest of a lock and the test of its rules, which the tests call alone.
    manifest: { of: manifestOf, problem: manifestProblem },
  };
};

// The role, for the test that lib/roles.cjs checks the name of its agent.
module.exports.WRITER_ROLE = WRITER_ROLE;
