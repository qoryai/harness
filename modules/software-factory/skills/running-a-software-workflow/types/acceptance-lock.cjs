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
const secrets = require('../lib/secrets.cjs');
const { FULL } = require('../lib/start.cjs');

// The role whose agent writes the checks of a lock in change mode, and the agent of
// software-factory that fills it.
const WRITER_ROLE = 'check-writer';
const WRITER = 'acceptance-check-writer';
// PUSHED_BY is the workflow whose runs push the lock: pushed_by of the lock's before_session in
// stacks/software/qory-stack.yaml.
const PUSHED_BY = 'write-acceptance-checks';

// The files of a test tool, which no lock holds when the start commit has them: the globs of
// test-tool-files.json in this skill's folder, each list by the name of its kind. A runner
// config, a dependency list or a lockfile sets up the tests of every check, and the build may
// need to change it.
const TOOL_FILES = path.join(__dirname, '..', 'test-tool-files.json');
const TOOL_KINDS = Object.entries(JSON.parse(fs.readFileSync(TOOL_FILES, 'utf8')));

module.exports = (lib) => {
  const {
    Context, Missing, approvedNumber, artifactFolder, askAbove, byPerson, criteria, criteriaFile,
    criteriaReads, criteriaTarget, criterionHash, criterionHashes, CRITERIA_HASHES, hashOf,
    inside, isObject, jsonFile, liveIn, linked, linkProblem, countedOf, lockReader,
    newestCriteria, noCriteria, num, parseJson, plural, pullCriteria, quote, quoteBoth, readFile,
    short, timeOf,
    versionsOf,
  } = lib;
  // The record of the questions that a check asks for (lib/due-questions.cjs).
  const due = require('../lib/due-questions.cjs')(lib);
  // The run's cause: the criteria whose locked checks the writer may write again.
  const rewrites = require('../lib/rewrites.cjs')(lib);
  const blockedCriterion = require('../lib/blocked-criterion.cjs')(lib);
  const ledger = require('../lib/ledger.cjs')(lib);
  const { agentOf, homeOf } = require('../lib/roles.cjs')(lib);
  const starts = require('../lib/start.cjs')(lib);
  const { changeRefused } = require('../lib/change-commands.cjs')(lib);

  const FILE = 'acceptance-lock.json';
  const runner = require('../lib/runner.cjs')(lib);
  const secondRuns = require('../lib/second-run.cjs')(lib);
  const branches = require('../lib/branch-commits.cjs')(lib);
  const checkCommands = require('../lib/check-commands.cjs')(lib);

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
  // `decision_at`, the time of that note. A criteria version opens a lock above the approval or
  // a second lock when a person stored it after the newest lock, or when it is linked to a note
  // that is newer than the newest lock and whose id has a kind that the lock knows:
  //   gd_, es_ and rc_ are free text, which the check cannot bind to a criterion; in a stage
  //   whose criteria are locked, the push check of the criteria let such a version change
  //   only the criteria that a member ticked or answered (lib/criteria-limit.cjs);
  //   an_ is the answer to a question, which the question rule binds to each criterion that
  //   the version changes or removes;
  //   any other kind is refused.
  // criteriaTarget computes the lock's target. A version's `note` never counts, because the
  // run that stores a version writes the note.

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
  // time and the criteria version that it locks, or NaN when the check does not read its
  // file; and `locks`, the locks that the lock replaces. A lock that a cancelled run wrote
  // counts for nothing: the run API (docs/contract/run-api.md of Qory Apiary, "GET
  // artifacts") sets its `cancelled` to true. A withdrawal is no lock, and the locks before it
  // still count, also while acceptance-lock is withdrawn: a lock protects approved checks, so
  // a withdrawal never opens a second lock of the same approval. A lock with the
  // JSON value of the newest lock that counts is that lock, and replaces only the locks before
  // it. A check reads each lock that counts: a plain `qory artifact pull` fetches one
  // version, so a check whose store lacks a lock exits 3 with the pull of that lock by its
  // number. The store of a push has one lock: the newest lock that counts, when the push
  // folder of qory has the newest version that no cancelled run wrote, and with an older
  // qory, whose push folder has the newest version by number, the newest lock by number,
  // cancelled or not.
  // A push reads the newest lock that counts when its store has it. That lock has the highest
  // criteria version of all locks, because each lock before it passed this check. When a
  // newer lock of a cancelled run is the one in the store, its criteria version is NaN, and
  // facts opens no lock by the approval beside it.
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
    // it, gets the line of lacksBefore, and a push never reads the newest lock as NaN. A check or
    // end --offline that lacks another lock gets the pull of that lock by its number,
    // because a plain pull fetches one version; a push has no pull to give.
    const withdrawn = context.withdrawn('acceptance-lock');
    const lacking = (number) => {
      // The line of lacksBefore is true only for the newest lock that counts, which is the
      // version before the withdrawal.
      if (withdrawn && number === newest) return context.lacksBefore('acceptance-lock', number);
      if (context.mode === 'push') return new Missing(PULL);
      return new Missing(`Run \`qory artifact pull acceptance-lock --version ${number}\`, ` +
        `then ${context.offline ? 'end' : 'check the lock'} again.`);
    };
    if (withdrawn && context.mode === 'push' && newest !== null && !stored.includes(newest)) {
      throw lacking(newest);
    }
    let same = false;
    const all = live.map((one) => {
      const lock = { number: one.number, at: one.at, time: time(one.at), criteria: NaN,
        doc: null };
      // A push reads the newest lock that counts, which its store must have when no newer
      // lock of a cancelled run exists, and the store of an older qory may lack it when one does.
      if (context.mode === 'push' && (one.number !== newest ||
        (one.number !== mounted && !stored.includes(newest)))) {
        return lock;
      }
      const file = path.join(context.store, 'acceptance-lock', 'main', `v${one.number}`, FILE);
      if (!stored.includes(one.number) || !fs.existsSync(file)) throw lacking(one.number);
      const lockText = readFile(file, `acceptance-lock version ${one.number}`)
        .replace(/\r\n?/g, '\n');
      if (one.number === newest && sameLock(lockText, pushed)) same = true;
      const doc = parseJson(lockText, `acceptance-lock version ${one.number}`);
      if (isObject(doc.criteria) && Number.isInteger(doc.criteria.version)) {
        lock.criteria = doc.criteria.version;
      }
      lock.doc = doc;
      return lock;
    });
    return { all, same, locks: all.filter((one) => !(same && one.number === newest)) };
  }

  // facts returns what every finding of the lock uses, for an approved criteria version.
  // `target` is the criteria version of criteriaTarget, the one that counts: the approved
  // version, or the newest version that a person stored after it, or that a decision links
  // after the newest lock. A new lock passes only at the target, so the fix of a finding is a
  // lock of the target, and only when a lock of the target can pass (`reachable`). `top` is
  // the newest criteria version in index.json, the one version that the push gets. `same` is
  // true when the lock is the newest lock pushed again.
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
    // shortcut: the reason shows the newest lock; the target of a reader is the lock before
    // the version (lockBefore of lib/build.cjs). Replace it when a lock check must fail on a
    // version older than the newest lock and needs the pull of that other lock.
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

    const top = newestCriteria(context);

    return { locks, approved, criteria, target, entry, opens, newest, reachable, top, same,
      why: () => why(target, all), whyOf: (number) => why(number, all) || '' };
  }

  // ask returns the findings for data, a lock of version, or of the target when version is
  // null, when no lock of the target passes:
  // - A push whose store lacks the newest lock gets a fault for the person who runs Qory.
  // - When the newest lock locks another version, and a note links the target that opens no
  //   lock, or no note gives a reason and a criterion of the target differs from the one that
  //   the newest lock locks (criteriaMoved), the version does not count: the finding is the
  //   question about the newer criteria of askAbove, with the reason of the note, if any.
  // - Else the criteria are the ones that the newest lock locks. A draft that keeps each check
  //   and support file of the newest lock (sameChecks) gets a line for the session to keep that
  //   lock; any other draft a line to lock the criteria version of the newest lock again, as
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
      return [askAbove(context, 'lock that version', newest.criteria, state.target, why)];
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
  // compares them, and no other, and each support file of last with its hash, and no other.
  function sameChecks(last, data) {
    const list = (doc, key) => (Array.isArray(doc[key]) ? doc[key].filter(isObject) : []);
    const left = list(last, 'checks');
    const now = list(data, 'checks');
    if (now.length !== left.length || !now.every((check) => {
      const at = left.findIndex((one) => one.criterion === check.criterion && keeps(one, check));
      return at >= 0 && left.splice(at, 1);
    })) return false;
    const key = (file) => JSON.stringify([spelled(file).path, spelled(file).repository,
      file.sha256]);
    const support = (doc) => list(doc, 'support').map(key).sort();
    return isDeepStrictEqual(support(last), support(data));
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

  // asked finds findings in run, and records the questions that they ask for.
  function asked(run, findings) {
    for (const finding of findings) run.find(finding);
    due.record(run.context, 'acceptance-lock', due.fromFindings(findings));
  }

  // targetWords returns the sentence on the target, with approved, with a person's upload or
  // with a linked note as its reason.
  function targetWords(state) {
    const { target, approved, entry } = state;
    const version = entry(target);
    if (target === approved) {
      return `Version ${num(target)} is the approved version of the acceptance criteria.`;
    }
    return version && !byPerson(version) && linked(version)
      ? `Version ${num(target)} is the newest criteria version that a note links.`
      : `Version ${num(target)} is the newest criteria version that a person stored.`;
  }

  // acceptanceLock adds one finding for a lock that fails the approval. With no approved
  // criteria version, every lock gets UNAPPROVED. A lock passes on to the check of Tests only
  // when it is the newest lock pushed again, with the same JSON value, or a new lock of the
  // target that opens beside every lock in index.json. Every other lock gets one finding: the
  // fix to set the target, only when a lock of the target can pass, else the line of ask. A
  // new lock of the version that the newest lock locks passes on only when selfRelock finds
  // nothing. A check and a push take the same branch: both use the newest criteria version in
  // index.json, and both compare a new lock with the newest lock.
  function acceptanceLock(run, files) {
    const { context } = run;
    context.requireIndex('acceptance-lock');
    run.did('approval');
    // The next steps read index.json, the store and the text of the lock, not its parsed
    // value, so they run before the schema check. Two criteria versions of one number, and a
    // lock that index.json and the store do not both have, exit 3 with the line to pull;
    // else, with no approved criteria version, UNAPPROVED is the one finding.
    // The check records the questions that its lines ask for, and else none
    // (lib/due-questions.cjs).
    due.record(context, 'acceptance-lock', []);
    const target = criteriaTarget(context, 'the lock');
    const { all, same, locks } = history(context, files.get(FILE));
    const approved = approvedNumber(context, 'acceptance-criteria');
    if (approved === null) {
      run.find(context.withdrawn('acceptance-criteria') ? WITHDRAWN : UNAPPROVED);
      return;
    }
    const data = jsonFile(run, 'acceptance-lock', FILE, files.get(FILE));
    if (!data) return;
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
    if (state.top > target) {
      asked(run, [askAbove(context, 'lock that version', target, state.top,
        state.whyOf(state.top))]);
    } else if (version === target || !reachable) {
      asked(run, ask(context, state, data, version));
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
      // A version above the target, which a run stored.
      run.find(`Set /criteria/version of ${FILE} to ${num(target)}.\n${targetWords(state)}\n` +
        `No person stored version ${num(version)}.`);
    }
  }

  // tableOf returns { version, commands } of plan, a build plan as Context.newest returns it,
  // { number, text }, or as planAt returns it: what checkRow of lib/plan.cjs reads.
  const tableOf = (plan) => ({ version: plan.version === undefined ? plan.number : plan.version,
    commands: plan.commands || lib.commandsOf(plan.text) });

  // folderProblems returns the fix and the cause of each check of checks that is at another
  // path of one folder of one repository than a check of another criterion before it, where
  // the targeted row of both in table has {folder}: the step of each check runs every test of
  // that folder, so each would run the other's tests. The cause names both paths. Two checks
  // in one test file are no problem, as with {path}.
  function folderProblems(table, checks) {
    const seen = new Map();
    const found = [];
    for (const check of checks.filter((one) => isObject(one) && typeof one.path === 'string')) {
      const { row } = lib.checkRow(table, check);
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
  // one of installsOf, with the modules of the plugin of context, the settings of context and
  // their full-suite limit (relockSettings); for an install that installsOf cannot compute,
  // such as one of files that git cannot list, two modules whose rows apply or an
  // install_command of another form, it returns that Missing, whose fix the check gives. A
  // push check and end --offline list no files of a commit, so there install is the one of
  // data when acceptedInstall accepts it. env is the environment of the call, and top the
  // working folder.
  function sameManifest(data, doc, plan, context) {
    const { env } = context;
    const top = context.workingFolder || process.cwd();
    const has = data.step_manifest;
    if (has === undefined && doc.step_manifest === undefined) return true;
    if (!plan || !isObject(has) || !Array.isArray(has.steps) || !isObject(has.steps[0]) ||
      !isObject(has.put_back) || !Array.isArray(has.put_back.base)) {
      return false;
    }
    const { homes, names } = homesOf(data, env, 'lock', null);
    let inputs;
    try {
      inputs = planInputs({ commands: lib.commandsOf(plan.text),
        deliverables: lib.deliverablesOf(plan.text) }, plan.number, data, fs.realpathSync(top),
      homes, names);
    } catch (error) {
      if (error instanceof Missing || error.code === 'ENOENT') return false;
      throw error;
    }
    const bases = new Map(has.put_back.base.filter((one) => isObject(one) &&
      one.repository !== undefined).map((one) => [one.repository, one.commit]));
    const wanted = manifestOf(data, { ...inputs, minutes: has.steps[0].minutes, homes, bases,
      names });
    if (context.mode !== 'check' || context.offline) {
      const accepted = acceptedInstall(has.install, wanted.put_back.base, context,
        isObject(doc.step_manifest) ? doc.step_manifest.install : undefined);
      if (accepted !== true) return accepted;
      if (has.install !== undefined) wanted.install = has.install;
      return isDeepStrictEqual(has, wanted);
    }
    try {
      const { settings, minutes } = relockSettings(context);
      const install = installsOf(wanted.put_back.base, { plugin: context.plugin,
        top: fs.realpathSync(top), homes, minutes, settings, env });
      if (install.length) wanted.install = install;
    } catch (error) {
      if (error instanceof Missing) return error;
      throw error;
    }
    return isDeepStrictEqual(has, wanted);
  }

  // relockSettings returns { settings, minutes }: the object software-factory of the
  // extensions of context, {} for none, and the full-suite limit of those settings, the
  // minutes of each install. Limits of another form exit 3 with the fix.
  function relockSettings(context) {
    const got = context.extensions()['software-factory'];
    const settings = got === undefined ? {} : got;
    const findings = repositorySettings.check(settings, [LIMITS]);
    if (findings.length) throw new Missing(findings[0], findings.slice(1), true);
    return { settings, minutes: { ...DEFAULTS,
      ...(isObject(settings[LIMITS]) ? settings[LIMITS] : {}) }.full_suite };
  }

  // acceptedInstall reports whether install, the member install of the step manifest of a
  // relock, holds only commands that the composed harness gives without the files of a
  // commit: at most one entry for each repository of base, each with the command of an
  // install row of a module of the plugin of context, or, for the run's repository, the
  // setting install_command, and minutes from 1 to the full-suite limit of the settings of
  // context. No install is accepted only when kept, the install of the newest lock, is none
  // too. Settings or rows that cannot be read return their Missing, whose fix the check gives.
  function acceptedInstall(install, base, context, kept) {
    if (install === undefined) return kept === undefined;
    if (!Array.isArray(install)) return false;
    let setting;
    let rows;
    let most;
    try {
      const { settings, minutes } = relockSettings(context);
      setting = checkCommands.installSetting(settings);
      most = minutes;
      rows = new Set(checkCommands.moduleRows(context.plugin).flatMap((one) => one.rows
        .filter((row) => row.kind === checkCommands.INSTALL).map((row) => row.command)));
    } catch (error) {
      if (error instanceof Missing) return error;
      throw error;
    }
    const repositories = base.map((one) => one.repository);
    const seen = new Set();
    return install.every((entry) => {
      if (!isObject(entry) || !Object.keys(entry).every((key) =>
        ['repository', 'command', 'minutes'].includes(key))) return false;
      const { repository, command, minutes } = entry;
      if (!repositories.includes(repository) || seen.has(repository)) return false;
      seen.add(repository);
      return typeof command === 'string' && (rows.has(command) ||
        (repository === undefined && command === setting)) &&
        Number.isInteger(minutes) && minutes >= 1 && minutes <= most;
    });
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
      for (const check of data.checks) {
        const got = lib.checkRow(table, check);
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
    : context.newest('build-plan', 'build-plan.md'));

  // tests finds each check of a criterion that criteria version /criteria/version does not
  // plan as Tests. It reads that version only when it is the newest criteria version in
  // index.json, in a check as in a push, so a check and a push agree: the store of a push has
  // only the newest version of the criteria. A check whose artifact folder has no file of the
  // version gets the line to pull it first, and a push whose store has none the line to
  // store the criteria.
  function tests(run, data, state) {
    run.did('criteria');
    const { context } = run;
    const { version } = data.criteria;
    const { target, reachable, top } = state;
    if (top !== version) {
      if (top !== target) {
        // A linked version that no lock opens for gets its reason, as the note that links it.
        asked(run, [askAbove(context, 'lock that version', target, top, state.whyOf(top))]);
      } else if (!reachable) {
        asked(run, ask(context, state, data, null));
      } else {
        run.find(`Set /criteria/version of ${FILE} to ${num(top)}, the newest criteria ` +
          `version.\nA push check reads only the newest version, and ${FILE} has version ` +
          `${num(version)}.`);
      }
      return;
    }
    const file = criteriaFile(context, version);
    if (file === null) {
      run.find(context.mode === 'push' ? noCriteria(FILE) : pullCriteria(version));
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
    const plan = context.newest('build-plan', 'build-plan.md');
    if (!plan) {
      run.find(`Store the build plan before you push ${FILE}.\nThe push check found no ` +
        'version of it.');
      return;
    }
    const table = tableOf(plan);
    if (!(table.commands.targeted || []).some((row) => row.command)) {
      run.find('Set a targeted command in ## Commands of the build plan, then push it.\n' +
        `Build plan version ${num(plan.number)} has none, so no check of ${FILE} can run.`);
      return;
    }
    data.checks.forEach((check) => {
      const got = lib.checkRow(table, check);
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
    for (const clash of folderProblems(table, data.checks)) run.find(clash.join('\n'));
  }

  // cloned finds, in a push with the folder of push --clone, each locked file whose bytes in
  // that clone of the pushed commit differ from its sha256 in data, or that the clone lacks.
  // It reads the files with lockReader.hashes, which follows no link, and runs nothing. With
  // no clone it finds nothing. A file with repository is read at .qory/repositories/<path> of
  // the clone, where qory clones each further repository at its start commit.
  function cloned(run, data) {
    const { clone } = run.context;
    if (!clone) return;
    if (!fs.existsSync(clone) || !fs.statSync(clone).isDirectory()) {
      throw new Missing('Give --clone the folder of the clone of the pushed commit.\n' +
        `${quote(clone)} is no folder.`);
    }
    run.did('files in the clone');
    const where = (file) => (file.folder ? `${file.folder}/${file.path}` : file.path);
    const { found, problems } = lockReader.hashes(clone, lockedFiles(data, {}, 'push'), {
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

  // spelled returns the identity of a listed file: its path with `//` and `.` parts collapsed,
  // and its repository in lower case, as lockedFiles reads them, so that a respelling of a
  // path or of a repository is the same file.
  const spelled = (file) => ({ ...file, path: path.posix.normalize(String(file.path)),
    repository: typeof file.repository === 'string' ? file.repository.toLowerCase() : undefined });

  // The members of a check that a lock keeps for a criterion that did not change. The command
  // is left out: lock writes the one that the build plan gives, so a kept check takes the
  // targeted command of a newer build plan, and the push check holds it to that plan. With a
  // new command, it takes failed_with, not_run or already_met from its run with that command
  // (keeps).
  const KEPT = ['sha256', 'path', 'repository', 'failed_with', 'not_run', 'already_met',
    'criterion_sha256'];
  // The members of KEPT that come from the run of a check.
  const RESULT = ['failed_with', 'not_run', 'already_met'];

  // keeps reports whether check, of a new lock, keeps old, a check of the same criterion in
  // the newest lock: every member of KEPT the same, but the members of RESULT when the
  // command of check, which lock fills from its row, differs from that of old. Such a check
  // runs again with the new command and takes the result of that run (proved).
  function keeps(old, check) {
    const [was, is] = [spelled(old), spelled(check)];
    const keys = old.command === check.command ? KEPT
      : KEPT.filter((key) => !RESULT.includes(key));
    return keys.every((key) => isDeepStrictEqual(was[key], is[key]));
  }

  // keptFiles finds each check of data, a new lock, that does not keep what the newest lock
  // has for the same criterion hash, and each support file that has the path of one of the
  // newest lock and other bytes, or that a new lock leaves out: a criterion that did not
  // change keeps its checks, as a whole list (keeps), unless the run's cause names it
  // (lib/rewrites.cjs), and a locked support file keeps its hash, so a changed support file
  // gets a new path. The lock pushed again is the newest lock, and a push whose store lacks
  // the newest lock gets a finding: the check fails closed.
  // A push does not hold kept checks: it has no record of the run's cause, so it lets a
  // changed check of a criterion that did not change through. qory lets only a session of
  // write-acceptance-checks push a lock (qory cmd/withheld.go:60-86), and there lock checks
  // the draft against the records first and needs the check review of each changed check
  // (unreviewed).
  // shortcut: a lock links no support file to a criterion, so every support file of the newest
  // lock stays listed while the new lock keeps a check of an unchanged criterion; replace it
  // when a lock links a support file to its criteria.
  function keptFiles(run, data, state) {
    if (state.same || !state.newest) return;
    const number = num(state.newest.number);
    const last = state.newest.doc;
    if (!isObject(last)) {
      run.find(`Report to a member: the store lacks acceptance-lock version ${number}.\n` +
        'The check cannot compare the checks that did not change, so the lock is refused.');
      return;
    }
    const before = Array.isArray(last.checks) ? last.checks.filter(isObject) : [];
    const { context } = run;
    const cause = context.mode === 'push' ? null : rewrites.causes(context.root, context.env);
    let unchanged = false;
    for (const criterion of new Set(data.checks.map((check) => check.criterion))) {
      const now = data.checks.filter((check) => check.criterion === criterion);
      const old = before.filter((check) => check.criterion === criterion);
      if (!old.some((check) => check.criterion_sha256 !== undefined &&
        now.some((one) => one.criterion_sha256 === check.criterion_sha256))) continue;
      unchanged = true;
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
    const files = (Array.isArray(last.support) ? last.support : []).filter(isObject);
    const listed = (Array.isArray(data.support) ? data.support : []).filter(isObject);
    for (const old of files) {
      const same = (file) => spelled(file).path === spelled(old).path &&
        spelled(file).repository === spelled(old).repository;
      const now = listed.find(same);
      if (now && now.sha256 !== old.sha256) {
        run.find(`Give the changed support file a new path in ${FILE}.\n` +
          `acceptance-lock version ${number} locks ${short(old.path, 60)} with other bytes.`);
      } else if (!now && unchanged) {
        run.find(`Keep the support file ${short(old.path, 40)} in ${FILE}.\n` +
          `acceptance-lock version ${number} locks it, and the lock keeps a check of a ` +
          'criterion that did not change.');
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
  // It passes only when the newest report of the check writer keeps it with the claim that
  // the start commit already meets its criterion (claimed of lib/blocked-criterion.cjs): the
  // check review of the draft, which each draft with a new check needs (unreviewed), then
  // judged that claim. A check that passes with no claim stays refused, and so does a draft
  // that turns a kept check with failed_with into one that is already met.
  function gate(data, root, io) {
    if (!isObject(data) || !Array.isArray(data.checks)) return [];
    const state = branches.branchState(io, 'lock');
    const off = state !== null && !state.onBase;
    const context = new Context(root, 'check', io.home);
    context.requireIndex('acceptance-lock');
    const last = newestOf(history(context, JSON.stringify(data)).all);
    const before = last && isObject(last.doc) && Array.isArray(last.doc.checks)
      ? last.doc.checks.filter(isObject) : [];
    // A second copy of a carried check never reaches the gate: keptFiles finds it.
    const found = [];
    let claims;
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
      } else if (!off && met) {
        if (claims === undefined) {
          claims = new Set(blockedCriterion.claimed(root, homeOf(io.plugin))
            .map((one) => one.id));
        }
        if (!claims.has(check.criterion)) {
          found.push([`Set failed_with in ${which}, or keep the check with a claim.`,
            `${check.criterion} has "already_met": true, and the newest report of the check ` +
            `writer has no item "- ${check.criterion}: kept: the start commit already meets ` +
            `${check.criterion}: <what it checked>".`]);
        }
      } else if (!off && check.failed_with === undefined) {
        found.push([`Set failed_with in ${which} to the exit of its run on the start commit.`,
          `${check.criterion} has a new check, and a new check must fail on ` +
          'the start commit before the lock.']);
      }
    });
    return found;
  }

  // fillLock fills a draft of the lock for lock <file>: the criterion hashes (fillCriteria),
  // and the command of each check (fillCommands), both from folder, the artifact folder of
  // the draft, and then the result of each kept check whose command changed (rerunKept). It
  // returns the findings of fillCommands and supportProblems, or else of unreviewed, or else
  // of rerunKept, or else of rewritten: with any, lock exits 1 with them and records no step
  // manifest. It records
  // the criterion of each line of rerunKept for the writer as a cause of the run under the key
  // lock (lib/rewrites.cjs), so that the writer may write that check again.
  function fillLock(data, folder, io) {
    fillCriteria(data, folder);
    const found = [...fillCommands(data, io, folder), ...supportProblems(data, folder, io)];
    if (found.length) return found;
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
  // newest lock does not is no kept check: the review judges its claim, so a clean report
  // that is older than the report of the check writer with that claim does not count
  // (unjudged). io is the io of lock.
  function unreviewed(data, folder, io) {
    if (!io || !isObject(data) || !Array.isArray(data.checks)) return [];
    const context = new Context(folder, 'check', io.home);
    let before = [];
    if (context.index) {
      try {
        const last = newestOf(history(context, JSON.stringify(data)).all);
        if (last && isObject(last.doc) && Array.isArray(last.doc.checks)) {
          before = last.doc.checks.filter(isObject);
        }
      } catch (error) {
        // The check of the draft reports a store that lacks a lock.
        if (!(error instanceof Missing)) throw error;
      }
    }
    const causes = rewrites.causes(folder, io.env);
    if (data.checks.every((check) => isObject(check) && !causes.has(check.criterion) &&
      before.some((old) => old.criterion === check.criterion && keeps(old, check) &&
        (check.already_met === undefined || old.already_met === check.already_met)))) {
      return [];
    }
    const review = ledger.unpassed(io, { id: 'checks', kind: 'checks' }, folder,
      { text: JSON.stringify(data), again: 'lock again' });
    if (review.findings.length || !review.report) return review.findings;
    const met = data.checks.filter((check) => isObject(check) && check.already_met === true &&
      !before.some((old) => old.criterion === check.criterion && old.already_met === true))
      .map((check) => check.criterion);
    return unjudged(met, review.report, folder, io);
  }

  // unjudged returns the finding of a claim that the check review did not judge: report, the
  // clean report of the review of a draft in folder, was written before the report of the
  // check writer that keeps the check of a criterion of met, the criteria that the draft has
  // as already met for the first time, with the claim. The review judged the draft with no
  // such claim, or with another one, so the reviewer judges it again. io is the io of lock.
  function unjudged(met, report, folder, io) {
    let written;
    try {
      written = fs.statSync(path.join(folder, report)).mtimeMs;
    } catch {
      return [];
    }
    const late = blockedCriterion.claimed(folder, homeOf(io.plugin))
      .filter((one) => met.includes(one.id) && one.at > written).map((one) => one.id);
    if (!late.length) return [];
    return [`Start ${path.basename(path.dirname(report))} on ${FILE}, then lock again.\n` +
      `The claim that the start commit already meets ${late[0]} is newer than the check ` +
      `review of the draft.\nThe report of this file is ${report}.`];
  }

  // rewrote returns { last, doc, ids } for data, a draft in the artifact folder folder: last is
  // the newest lock in the index of folder, doc its document, and ids the set of the criteria
  // that did not change, by their hash, and whose check the draft does not keep (keeps): the
  // checks that the draft writes again. With no such lock, ids is empty. io is the io of lock.
  function rewrote(data, folder, io) {
    const none = { last: null, doc: null, ids: new Set() };
    if (!io || !isObject(data) || !Array.isArray(data.checks)) return none;
    const context = new Context(folder, 'check', io.home);
    if (!context.index) return none;
    let last;
    try {
      last = newestOf(history(context, JSON.stringify(data)).all);
    } catch (error) {
      // The check of the draft reports a store that lacks a lock.
      if (error instanceof Missing) return none;
      throw error;
    }
    const doc = last && isObject(last.doc) ? last.doc : null;
    if (!doc || !Array.isArray(doc.checks)) return none;
    const old = doc.checks.filter(isObject);
    const ids = new Set(data.checks.filter((check) => isObject(check) &&
      old.some((one) => one.criterion === check.criterion &&
        one.criterion_sha256 === check.criterion_sha256) &&
      !old.some((one) => one.criterion === check.criterion && keeps(one, check)))
      .map((check) => check.criterion));
    return { last, doc, ids };
  }

  // relocked records, once the push stored data as the new lock, each criterion that did not
  // change and whose check the new lock changes (rewrote), so that the end check finds each
  // one that no record of a change of the kind check has (lib/blocked-criterion.cjs). The
  // index of folder is the one before the push, so its newest lock is the lock that data
  // replaces.
  // It records too each criterion whose check the new lock has as already met and the lock
  // that it replaces does not, so that the end check asks for the record of the kind
  // already_met also when a later report of the writer no longer has the claim.
  function relocked(data, folder, io) {
    const { doc, ids } = rewrote(data, folder, io);
    rewrites.recordRelock(folder, io.env, [...ids]);
    const old = doc && Array.isArray(doc.checks) ? doc.checks.filter(isObject) : [];
    const met = (isObject(data) && Array.isArray(data.checks) ? data.checks : [])
      .filter((check) => isObject(check) && check.already_met === true &&
        !old.some((one) => one.criterion === check.criterion && one.already_met === true))
      .map((check) => check.criterion);
    rewrites.recordRelock(folder, io.env, met, rewrites.MET);
  }

  // rewritten returns a finding for each check of a criterion that did not change, that a
  // draft writes again, and whose file the draft locks with the bytes that the start commit of
  // its repository has, when the newest lock records other bytes: a session before this run
  // changed the locked check, and the draft keeps that change as it is. The start commit of
  // each repository is the one of qory.start_commits in the inputs.json of --inputs, as
  // startOf reads it for a further repository, not the start_commit that the writer writes;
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
    for (const file of files.slice(0, doc.checks.length)) {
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

  // The last line of a finding of supportProblems.
  const FREE = 'The build may change it, and the tamper review reads its change.';

  // supportProblems returns a finding for each support file of data, a draft in the artifact
  // folder folder, that the newest lock does not hold, that the start commit of its repository
  // has, and that is a file of a test tool (TOOL_KINDS), or that a file cell of the Files of
  // the build plan of draftPlan names or a folder cell holds. Such a file is the build's to
  // change, so the lock leaves it free and the tamper review reads its change. A helper or a
  // fixture that the writer added is not on the start commit, or is one that writersOf finds,
  // so the lock holds it, also in a folder cell or with the name of a file of a test tool. A
  // file that the newest lock holds is no finding: keptFiles keeps it while a check of an
  // unchanged criterion is kept. Each file that leftOvers finds is a finding too. io is the
  // io of lock.
  function supportProblems(data, folder, io) {
    if (!io || !isObject(data) || !Array.isArray(data.checks)) return [];
    // A draft with no support member has no support file, and leftOvers still reads it.
    const files = lockedFiles(data, io.env || {}, 'lock', io);
    if (!files) return [];
    let writers;
    // left reports whether file, an entry of lockedFiles, is a file of the run's repository
    // that a writer of an earlier round left (writersOf).
    const left = (file) => {
      if (writers === undefined) writers = writersOf(io, branches.branchState(io, 'lock'));
      return !file.folder && writers !== null && writers.writer(path.posix.normalize(file.path));
    };
    const held = new Set(newestSupport(folder, io, data).map((one) => placeKey(spelled(one))));
    const kinds = TOOL_KINDS.map(([kind, globs]) => ({ kind: kind.replace(/_/g, ' '),
      globs: lib.globs.compileGlobs(globs) }));
    let cells;
    // cellsOf returns the Files cells of the build plan, each with the id of its row.
    const cellsOf = () => {
      if (cells === undefined) {
        const plan = draftPlan({ cwd: io.cwd, inputs: io.inputs === null ? undefined : io.inputs,
          env: io.env, folder, io });
        cells = plan ? lib.deliverablesOf(plan.text).flatMap((row) => row.paths
          .map((cell) => ({ id: row.id, cell: path.posix.normalize(cell) }))) : [];
      }
      return cells;
    };
    // namedBy returns the first file cell of the build plan whose path is full, or else the
    // first folder cell that holds full, or undefined.
    const namedBy = (full) => cellsOf().find(({ cell }) => cell === full) ||
      cellsOf().find(({ cell }) => cell.endsWith('/') && full.startsWith(cell));
    const found = [];
    files.slice(data.checks.length).forEach((file, at) => {
      if (file.problem || held.has(placeKey(spelled(file.entry)))) return;
      const rel = path.posix.normalize(file.path);
      const full = file.folder ? `${file.folder}/${rel}` : rel;
      const tool = kinds.find(({ globs }) => lib.globs.matchesAny(globs, rel));
      const named = tool ? null : namedBy(full);
      if (!(tool || named) || !onStart(data, file, io) || (!tool && left(file))) return;
      found.push(tool
        ? [`Remove support file ${at + 1} from ${FILE}: a lock holds no file of a test tool.`,
          `${short(rel, 50)} is on the start commit, and is one of the ${tool.kind} that ` +
          `${path.basename(TOOL_FILES)} lists.`, FREE]
        : named.cell.endsWith('/')
          ? [`Remove support file ${at + 1} from ${FILE}: a Files cell of the build plan ` +
            'holds it.', `${short(full, 50)} is on the start commit, and the Files of ` +
            `${short(named.id, 10)} have its folder ${short(named.cell, 30)}.`, FREE]
          : [`Remove support file ${at + 1} from ${FILE}: a Files cell of the build plan ` +
            'names it.', `${short(full, 50)} is on the start commit, and the Files of ` +
            `${short(named.id, 10)} have it as a file.`, FREE]);
    });
    if (writers === undefined) writers = writersOf(io, branches.branchState(io, 'lock'));
    return [...found, ...leftOvers(data, writers, cellsOf, kinds)];
  }

  // leftOvers returns a finding for each file that writers adds, in a folder cell of cellsOf
  // or in the folder of a check of the run's repository, other than a check or a file of a
  // test tool by kinds, that the support of data, a draft, lacks: a check may use it, and
  // without the lock a step may change it. writers is the value of writersOf, null for none.
  function leftOvers(data, writers, cellsOf, kinds) {
    if (writers === null) return [];
    const ours = (entries) => entries.filter((one) => isObject(one) &&
      one.repository === undefined && typeof one.path === 'string')
      .map((one) => path.posix.normalize(one.path));
    const checks = ours(data.checks);
    const listed = new Set([...checks, ...ours(data.support || [])]);
    const folders = checks.map((one) => path.posix.dirname(one));
    const inside = (rel) => folders.some((one) => one === '.' || rel.startsWith(`${one}/`)) ||
      cellsOf().some(({ cell }) => cell.endsWith('/') && rel.startsWith(cell));
    return writers.added().filter((rel) => !listed.has(rel) && inside(rel) &&
      !kinds.some(({ globs }) => lib.globs.matchesAny(globs, rel)) && writers.writer(rel))
      .map((rel) => [`Add ${short(rel, 70)} to support.`, 'An earlier writer left it on the ' +
        'start commit, and the base commit lacks it.']);
  }

  // writersOf returns { added, writer } for the run's repository of the session of io, with
  // state, as branchState returns it: added() lists each file of the start commit of state
  // that its base commit lacks, and writer(rel) reports whether rel is such a file that a
  // writer of an earlier round left. That is a file whose newest commit that added it, after
  // the base, a checks step of the build ledger made, between the base and the commit of a
  // done row, or a commit by qory <qory@localhost> (qory internal/preparation/push.go:72-73,
  // verbs/scope.cjs:46) with one parent, the base or the commit of a checks row or another
  // such commit: "Changes left by run N", which qory commits at the push step from what the
  // run left (qory cmd/pushstep.go:38 and 351), or "checks", which freeze checks commits
  // (verbs/scope.cjs:514-520 and 674-680) also in a step that then fails. A file of a
  // person's commit is no writer's, so a folder cell frees it. It returns null when the
  // session is off the base (a step of Build), or when the start commit is the base, or
  // when the checkout lacks the base or the start commit, or the ledger cannot be read.
  // shortcut: with a step of Build, writersOf returns null, so a relock frees each helper
  // that an earlier writer left in a folder cell; replace it when the ledger lists the
  // files of each step.
  // shortcut: a failed checks step that committed before it ended, other than by freeze,
  // leaves a commit that the ledger lacks, so a commit of qory on it is no writer's; replace
  // it when the ledger records the head at the end of a failed step.
  // shortcut: a step begin that is refused writes no row (core running-a-workflow
  // verbs/ledger.cjs:503-506), so a Build session that edits on the commit of a checks row
  // and is refused leaves commits of qory whose files count as the writer's; replace it
  // when qory marks the session of each such commit.
  // shortcut: a session can edit .reports/build-ledger.json, as rows of verbs/ledger.cjs
  // show, so a forged row can lock or free a file; replace it when the lock reads the
  // stored ledger.
  // shortcut: a further repository has no base in inputs.json (lib/start.cjs), so only its
  // start commit counts; replace it when qory writes a base for each repository.
  function writersOf(io, state) {
    if (!state || !state.onBase || state.start === state.base) return null;
    const { env } = io;
    const top = fs.realpathSync(io.cwd);
    if (git.resolve(top, env, state.base) === null || git.resolve(top, env, state.start) === null) {
      return null;
    }
    let ledger;
    try {
      ledger = lib.readLedger(artifactFolder(io));
    } catch (error) {
      if (error instanceof Missing) return null;
      throw error;
    }
    const rows = ledger ? ledger.steps.filter((row) => row.kind === 'checks') : [];
    const ran = (args) => git.git(top, args, { env });
    const ancestor = (one, of) => ran(['merge-base', '--is-ancestor', one, of]).status === 0;
    // made reports whether a done checks row made commit, and left whether commit is a commit
    // of qory that a checks session left, up to 20 commits of freeze checks after a row.
    const made = (commit) => rows.some((row) => row.commit !== undefined &&
      ancestor(commit, row.commit) && !ancestor(commit, row.base));
    const ends = new Set(rows.flatMap((row) => [row.base, row.commit]));
    const left = (commit, depth = 0) => {
      const shown = ran(['log', '-1', '--format=%an%x00%ae%x00%P%x00%s', commit, '--']);
      const [name, email, parents, subject] = shown.status === 0
        ? shown.stdout.replace(/\n$/, '').split('\0') : [];
      if (name !== 'qory' || email !== 'qory@localhost' || !git.COMMIT.test(parents || '') ||
        !(subject === 'checks' || /^Changes left by run [1-9][0-9]*$/.test(subject))) {
        return false;
      }
      return ends.has(parents) || (depth < 20 && left(parents, depth + 1) &&
        ran(['log', '-1', '--format=%s', parents, '--']).stdout.trim() === 'checks');
    };
    let list;
    const known = new Map();
    const added = () => {
      if (list === undefined) {
        const diff = git.git(top, ['diff', '--name-only', '-z', '--no-renames',
          '--diff-filter=A', state.base, state.start, '--'], { env, raw: true });
        list = diff.error || diff.status !== 0 ? [] : checkCommands.listed(diff.stdout);
      }
      return list;
    };
    const writer = (rel) => {
      if (!known.has(rel)) {
        const by = added().includes(rel) ? ran(['log', '-1', '--no-renames', '--diff-filter=A',
          '--format=%H', state.start, `^${state.base}`, '--', rel]) : null;
        const commit = by && by.status === 0 ? by.stdout.trim() : '';
        known.set(rel, git.COMMIT.test(commit) && (made(commit) || left(commit)));
      }
      return known.get(rel);
    };
    return { added, writer };
  }

  // newestSupport returns the support files of the newest lock that the artifact folder
  // folder lists, or [] for none, as rerunKept reads that lock. data is the draft.
  function newestSupport(folder, io, data) {
    const context = new Context(folder, 'check', io.home);
    if (!context.index) return [];
    let last;
    try {
      last = newestOf(history(context, JSON.stringify(data)).all);
    } catch (error) {
      // The check of the draft reports a store that lacks a lock.
      if (error instanceof Missing) return [];
      throw error;
    }
    return last && isObject(last.doc) && Array.isArray(last.doc.support)
      ? last.doc.support.filter(isObject) : [];
  }

  // onStart reports whether the start commit of the repository of file, an entry of
  // lockedFiles for data, has the file: start_commit of data in the run's repository, and its
  // commit in qory.start_commits of the lock's --inputs in a further repository. A start
  // commit that the checkout lacks, and a further repository with no single start commit,
  // exit 3: the lock cannot tell a file of the start from a helper that the writer added. A
  // start_commit of the draft that is no full commit is no finding here: the check of the
  // draft reports it.
  function onStart(data, file, io) {
    if (!file.folder && !(typeof data.start_commit === 'string' &&
      FULL.test(data.start_commit))) return false;
    const { home, commit } = startOf(data, file, io);
    return git.git(home, ['cat-file', '-e', `${commit}:${path.posix.normalize(file.path)}`],
      { env: io.env }).status === 0;
  }

  // startOf returns { home, commit } for file, an entry of lockedFiles for data: the top of
  // its repository and its start commit, as onStart reads them, or exits 3 as onStart does.
  function startOf(data, file, io) {
    const top = fs.realpathSync(io.cwd);
    const home = file.folder ? path.join(top, file.folder) : top;
    let commit = data.start_commit;
    if (file.folder) {
      const start = starts.readStart(io.cwd, io.inputs === null ? undefined : io.inputs, io.env);
      const at = realOf(top, file.folder);
      const found = [...new Set((start.commits || []).filter((one) =>
        realOf(one.path, '') === at).map((one) => one.commit))];
      commit = found.length === 1 ? found[0] : null;
    }
    if (typeof commit !== 'string' || git.resolve(home, io.env, commit) === null) {
      const line = (shown) => 'Report to a member: the lock cannot read the start commit of ' +
        `${shown}.`;
      throw new Missing(file.folder ? fitted(line, file.folder.slice(FURTHER.length + 1))
        : line('the run\'s repository'), ['The lock needs it to tell a file of the start from ' +
        'a helper that the writer added.']);
    }
    return { home, commit };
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
    let last;
    try {
      last = newestOf(history(context, JSON.stringify(data)).all);
    } catch (error) {
      // The check of the draft reports a store that lacks a lock.
      if (error instanceof Missing) return [];
      throw error;
    }
    const before = last && isObject(last.doc) && Array.isArray(last.doc.checks)
      ? last.doc.checks.filter(isObject) : [];
    const changed = data.checks.filter((check) => isObject(check) &&
      (check.failed_with !== undefined || check.already_met === true) && before.some((old) =>
        old.criterion === check.criterion && old.command !== check.command && keeps(old, check)));
    if (!changed.length) return [];
    const state = branches.branchState(io, 'lock');
    if (state !== null && !state.onBase) {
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
    for (const check of changed) {
      const ran = runTargeted(io, check.path);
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
  // line that names the record, or { stop } with the lines of a stop of the run.
  function runTargeted(io, file) {
    const verb = io.registry().verbs.run;
    const lines = [];
    const print = (findings, end) => {
      for (const finding of findings) lines.push(...[].concat(finding).join('\n').split('\n'));
      if (end !== null && end !== undefined) lines.push(String(end));
    };
    const sink = { write: (text) => lines.push(...String(text).split('\n').filter(Boolean)) };
    const sub = { ...io, out: sink, err: sink, print, firstLine: undefined };
    const rest = [file, ...(io.inputs ? ['--inputs', io.inputs] : [])];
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
    return record ? { state: record.state, exit: record.exit, line } : { state: null, line };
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
    return new Context(from, 'check', null).newest('build-plan', 'build-plan.md') || null;
  }

  // fillCommands writes into each check of data, a draft of the lock in the artifact folder
  // folder, the command and the format of the targeted row of its path in the newest build
  // plan, the command filled with the path relative to the check's repository (checkRow of
  // lib/plan.cjs), as the push check reads them (commands), also for a check that the newest
  // lock keeps. The build plan is the one of draftPlan: that of qory.start_artifacts in the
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
    const checks = data.checks.filter((check) => isObject(check) &&
      typeof check.path === 'string');
    const found = [];
    const filled = [];
    for (const check of checks) {
      const got = lib.checkRow(table, check);
      if (got.problem) {
        found.push(got.problem);
        continue;
      }
      filled.push(check);
      if (!got.command) continue;
      check.command = got.command;
      if (got.row.format) check.format = got.row.format;
    }
    return found.concat(folderProblems(table, filled));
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
  // running-a-software-workflow, "Further repositories").
  const FURTHER = '.qory/repositories';

  // runRepositories returns { paths, lower }: the paths of QORY_RUN_REPOSITORIES in env as
  // written in the list, and the same paths in lower case, or null outside a run. The first
  // is the run's repository (qory CHANGELOG, "the first entry of `QORY_RUN_REPOSITORIES`"),
  // and the others are its further repositories. qory compares the paths in any letter case
  // on github.com (qory docs/run.md, "compared in any letter case"), so the lock compares
  // them in lower case, and reads a further repository from its folder as written in the
  // list.
  function runRepositories(env) {
    const paths = String(env.QORY_RUN_REPOSITORIES || '').split(',').map((one) => one.trim());
    return paths[0] ? { paths, lower: paths.map((one) => one.toLowerCase()) } : null;
  }

  // lockedFiles returns the files that the lock data lists for checks.cjs lock and lock
  // --verify: the file of each check and each support file. A file with no `repository` is
  // in the run's repository, the working folder; a file with `repository` is in the further
  // repository of that path, under FURTHER. In a run, a `repository` must be a further
  // repository of QORY_RUN_REPOSITORIES: the run's repository is the working folder, and its
  // files have no `repository`. It returns null when data has no such lists, so that lock
  // reports the finding of the schema.
  //
  // Only lock, lock --verify and step end call it. The push check of the type (checks.cjs
  // push) does not test `repository`: qory runs it outside the session, with no
  // QORY_RUN_REPOSITORIES, and its inputs.json has no list of the run's repositories. Verify's
  // `lock --verify --version <N>` is the test that binds. So in a run, when inputs.json in the
  // harness home of io has qory.run_id (runId of lib/start.cjs), a list that is not set, is
  // empty or has an empty first entry exits 3, and only outside a run, or with no io, is the
  // test left out; QORY_RUN_ID counts for nothing. Only qory sets the list, so the line sends
  // the session to a member. verb is `lock`, `lock --verify` or `step end`.
  function lockedFiles(data, env = {}, verb = 'lock', io = null) {
    if (!isObject(data) || !Array.isArray(data.checks)) return null;
    if (data.support !== undefined && !Array.isArray(data.support)) return null;
    const listed = runRepositories(env);
    if (listed === null && io && starts.runId(io, verb)) {
      throw new Missing('Report to a member: the run has no list of its repositories, so ' +
        `${verb} cannot check them.`, [env.QORY_RUN_REPOSITORIES === undefined
        ? 'QORY_RUN_REPOSITORIES is not set.'
        : `QORY_RUN_REPOSITORIES is "${env.QORY_RUN_REPOSITORIES}".`]);
    }
    const out = [];
    const entries = [...data.checks.map((entry, at) => [entry, `check ${at + 1}`, true]),
      ...(data.support || []).map((entry, at) => [entry, `support file ${at + 1}`, false])];
    for (const [entry, which, check] of entries) {
      if (!isObject(entry) || typeof entry.path !== 'string' ||
        !['string', 'undefined'].includes(typeof entry.repository)) return null;
      let spelled = entry.repository;
      let problem;
      if (listed !== null && spelled !== undefined) {
        const at = listed.lower.indexOf(spelled.toLowerCase());
        if (at === 0) {
          problem = [`Remove \`repository\` from ${which} of ${FILE}.`,
            `\`repository\` is "${spelled}", the run's repository.`];
        } else if (at < 0) {
          problem = [`Remove \`repository\` from ${which} of ${FILE}.`,
            `\`repository\` is "${spelled}", and the run has no such repository.`];
        } else {
          spelled = listed.paths[at];
        }
      }
      const folder = spelled === undefined ? '' : `${FURTHER}/${spelled}`;
      // record is what `writable` reads of a check: the id of its criterion, its hash and the
      // criteria version of the lock. A support file has none.
      const record = check ? { criterion: entry.criterion, hash: entry.criterion_sha256,
        version: isObject(data.criteria) ? data.criteria.version : undefined } : undefined;
      out.push({ folder, path: entry.path, entry, ...(record ? { record } : {}),
        ...(problem ? { problem } : {}) });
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
  // (stepclone.go:262-300, putback.go:47-63). A cell under the folder of a further
  // repository, or that folder, is a path of that repository.
  function manifestOf(data, { results, cells, minutes, homes, bases, names = new Map() }) {
    const locked = [...data.checks, ...(data.support || [])];
    const readOnly = once(locked.map((entry) => ({ ...repositoryOf(entry, names),
      path: entry.path })));
    const counts = new Map();
    const steps = data.checks.map((check, at) => {
      const count = (counts.get(check.criterion) || 0) + 1;
      counts.set(check.criterion, count);
      return { id: `${check.criterion}-${count}`, ...repositoryOf(check, names),
        command: check.command, result_file: results[at], minutes, read_only: readOnly };
    });
    const folders = once(locked.map((entry) => ({ ...repositoryOf(entry, names),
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

  // filesAt returns the paths of the files of one, an entry of put_back.base, at its commit in
  // its repository, whose top folder is folder, as git ls-tree --full-tree lists them and
  // listed of lib/check-commands.cjs reads them. A commit that git cannot list exits 3 with
  // the line for a member and git's first line, or the cause when the commit is no full
  // commit or folder is missing, and the error has unread set to one.
  function filesAt(folder, one, env) {
    const { commit } = one;
    const full = typeof commit === 'string' && git.COMMIT.test(commit);
    const there = Boolean(folder) && fs.existsSync(folder);
    const ran = full && there ? git.git(folder, ['ls-tree', '-r', '-z', '--name-only',
      '--full-tree', commit], { env, raw: true }) : null;
    if (ran && !ran.error && ran.status === 0) return checkCommands.listed(ran.stdout);
    const name = one.repository === undefined ? 'the run\'s repository'
      : short(one.repository, 40);
    let why;
    if (!full) why = `${lib.schema.shown(commit ?? null)} is no full commit.`;
    else if (!there) why = 'The working folder has no folder of the repository.';
    else if (ran.error) why = ran.error.message;
    else {
      why = String(ran.stderr || '').split('\n').map((line) => line.trim()).find(Boolean) ||
        `git ls-tree exited with ${ran.status}.`;
    }
    if (secrets.scanLine(why, secrets.secretValues(env))) {
      why = 'Its error line has a key, so the line is left out.';
    }
    const error = new Missing(`Report to a member: git ls-tree of ${name} at ` +
      `${String(commit).slice(0, 12)} failed.`, [why.slice(0, 100)]);
    error.unread = one;
    throw error;
  }

  // installsOf returns the member install of a step manifest whose put_back.base is base: one
  // entry { repository?, command, minutes } for each repository of base that has an install
  // command, in the order of base, with minutes the full-suite limit. The run's repository
  // takes install_command of settings, the object software-factory, and else, as a further
  // repository does, the install row of a module of plugin that applies to its files at its
  // commit of base (installOf of lib/check-commands.cjs). top is the working folder, and homes
  // the folder of each further repository below it, by its name. With no install row in any
  // module, it lists no files. A list of files that git cannot read, and two modules whose
  // rows apply, exit 3 with their fix (filesAt, installOf).
  function installsOf(base, { plugin, top, homes, minutes, settings, env }) {
    const setting = checkCommands.installSetting(settings);
    let modules = null;
    const out = [];
    for (const one of base) {
      const further = one.repository !== undefined;
      let command = further ? undefined : setting;
      if (command === undefined) {
        modules = modules || checkCommands.moduleRows(plugin);
        if (!modules.some((module) => module.rows.some((row) =>
          row.kind === checkCommands.INSTALL))) continue;
        const folder = further ? homes.get(one.repository) : '';
        const files = filesAt(folder === undefined ? null : path.join(top, folder), one, env);
        command = checkCommands.installOf({ modules, files, repository: one.repository });
      }
      if (command !== null) {
        out.push({ ...(further ? { repository: one.repository } : {}), command, minutes });
      }
    }
    return out;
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
    [...data.checks, ...(data.support || [])].every((entry) => entry.repository === undefined ||
      REPOSITORY.test(entry.repository));

  // homesOf returns { homes, names, blocked }: the folder of each further repository of data
  // below the working folder, by its name as QORY_RUN_REPOSITORIES writes it, which
  // lockedFiles reads; names, that name by the `repository` of the lock; and whether
  // lockedFiles stops on a file, such as one whose `repository` is the run's repository.
  // Outside a run the name is the `repository` of the lock.
  function homesOf(data, env, verb, io) {
    const homes = new Map();
    const names = new Map();
    const files = lockedFiles(data, env, verb, io) || [];
    for (const file of files.filter((one) => one.entry.repository !== undefined)) {
      const name = file.folder.slice(FURTHER.length + 1);
      homes.set(name, file.folder);
      names.set(file.entry.repository, name);
    }
    return { homes, names, blocked: files.some((file) => file.problem !== undefined) };
  }

  // planInputs returns { results, cells } of plan, build-plan version number as planAt
  // returns it, for the checks of data: results[i] is the Result file of the targeted row of
  // checks[i] (checkRow of lib/plan.cjs), relative to the folder of the check's repository,
  // which is top for the run's repository and below top for a further repository, by homes
  // and names as homesOf returns them; cells has the paths of every Files cell. A path that
  // no row or two rows match, or that the lock cannot put in a shell command, and a row with
  // no Result file, exit 3 with the fix. lock finds the paths first, in fillLock, with exit 1.
  function planInputs(plan, number, data, top, homes, names) {
    const table = { version: number, commands: plan.commands };
    const results = data.checks.map((check) => {
      const got = lib.checkRow(table, check);
      if (got.problem) throw new Missing(got.problem[0], got.problem.slice(1));
      const name = check.repository === undefined ? undefined
        : names.get(check.repository) || check.repository;
      const root = name === undefined || !homes.has(name) ? top : path.join(top, homes.get(name));
      const file = got.row.resultFile && runner.relative(root, got.row.resultFile);
      if (!file) {
        throw new Missing('Set the Result file of targeted in the build plan to a path in the ' +
          'checkout, then push it.', [`Row ${got.row.row} of targeted in build-plan version ` +
          `${num(number)} has none, and the step manifest of the lock needs it.`]);
      }
      return file;
    });
    return { results, cells: plan.deliverables.flatMap((one) => one.paths) };
  }

  // writeManifest returns the step manifest of data, a draft whose build_plan is version
  // number of store, whose index.json lists sha256 for its file, from the working folder of
  // io. start is the start of the run, as readStart returns it, and inputs the path of its
  // inputs.json, undefined outside a run. The base of a further repository is its commit in
  // start.commits. install is the one of installsOf, with the full-suite limit and the
  // settings of inputs. A plan whose bytes have another SHA-256, and a manifest with a fault,
  // exit 3 with its fix.
  function writeManifest(data, io, store, number, sha256, start, inputs) {
    const top = fs.realpathSync(io.cwd);
    const plan = lib.planAt(store, io, number);
    if (!plan) {
      throw new Missing(`Pull build-plan version ${num(number)}, then lock again.`,
        [`The lock records build-plan version ${num(number)}, and the pulled artifacts lack it.`]);
    }
    if (plan.sha256 !== sha256) {
      throw new Missing(`Report to a member: the bytes of build-plan version ${num(number)} ` +
        'differ from index.json.', [`Its build-plan.md has the SHA-256 ` +
        `${plan.sha256.slice(0, 12)}, and index.json lists ${sha256.slice(0, 12)}.`]);
    }
    const { homes, names } = homesOf(data, io.env || {}, 'lock', io);
    const { results, cells } = planInputs(plan, number, data, top, homes, names);
    const limit = limits({ inputs, top, env: io.env });
    if (limit.problem) throw new Missing(limit.problem, limit.more, limit.listed);
    const { settings } = repositorySettings.read({ inputs, top, env: io.env });
    const bases = new Map();
    for (const [repository, folder] of homes) {
      if (!start.commits) {
        throw new Missing(`Lock the checks of ${short(repository, 40)} in a run.`,
          ['Outside a run its start commit is unknown, and the step manifest needs it.']);
      }
      const at = realOf(top, folder);
      const commits = [...new Set(start.commits.filter((one) => realOf(one.path, '') === at)
        .map((one) => one.commit))];
      if (commits.length !== 1) {
        throw new Missing(fitted((shown) => 'Report to a member: inputs.json lists no single ' +
          `start commit of ${shown}.`, repository), [`qory.start_commits has ${commits.length
          ? 'two commits' : 'no entry'} for ${folder}.`]);
      }
      bases.set(repository, commits[0]);
    }
    const manifest = manifestOf(data, { results, cells, homes, bases, names,
      minutes: limit.minutes.targeted_checks });
    const install = installsOf(manifest.put_back.base, { plugin: io.plugin, top, homes,
      minutes: limit.minutes.full_suite, settings, env: io.env });
    if (install.length) manifest.install = install;
    const problem = manifestProblem(manifest, top, homes);
    if (problem) throw new Missing(problem[0], problem.slice(1));
    return manifest;
  }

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
    }
    const number = store === null ? null : lib.newestPulled(store, io);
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
    if (ready(data)) {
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

  // verifyManifest returns the findings of lock --verify on step_manifest of data, the stored
  // lock: none when it passes the schema and the rules of manifestProblem, and is what
  // manifestOf computes from data, with the minutes and the bases of further repositories
  // that the manifest has. Those come from the run that made the lock: the minutes must be 1
  // to MOST, the base of the run's repository must be the lock's commit, and each further
  // base an ancestor of that repository's HEAD. The Result file of each step and keep come
  // from the build-plan version that data records, in qory.start_artifacts in a run and in
  // the artifact folder outside one, whose bytes must have the SHA-256 that data records.
  // Where that version is absent, as in Verify, whose start pulls no build plan, they are
  // taken from the manifest as written, when they pass the rules that need no plan: each
  // Result file lies in its repository and outside the locked files (manifestProblem), each
  // step's command is its check's command, and each kept file lies in a folder of
  // put_back.folders and is no locked file. qory runs the lock that source.json of the step
  // results names. install is the one of installsOf, with the settings of the inputs.json of
  // the run, or of the harness report outside one, and their full-suite limit as its minutes
  // (settingsOf). A further base whose files git cannot list gets the finding on the history
  // of its repository, ahead of any finding on install.
  function verifyManifest(data, io) {
    const stored = data.step_manifest;
    // A file that lockedFiles stops on has its finding, and the manifest adds nothing to it.
    const { homes, names, blocked } = homesOf(data, io.env || {}, 'lock --verify', io);
    if (blocked) return [];
    if (!isObject(stored)) {
      return [[`${AGAIN}the lock has no step manifest.`,
        'qory runs the locked checks from the step manifest of the lock.']];
    }
    const top = fs.realpathSync(io.cwd);
    const problem = manifestProblem(stored, top, homes);
    if (problem) {
      return [problem[0].startsWith(AGAIN) ? problem
        : [`${AGAIN}the step manifest breaks a rule that qory checks.`, ...problem]];
    }
    const minutes = stored.steps[0].minutes;
    if (minutes > MOST) {
      return [[`${AGAIN}the steps of the step manifest have ${minutes} minutes.`,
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
    const number = data.build_plan.version;
    const plan = planOf(io, number);
    if (plan && plan.sha256 !== data.build_plan.sha256) {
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
      const { settings, minutes: full } = settingsOf(io, top);
      const install = installsOf(wanted.put_back.base, { plugin: io.plugin, top, homes,
        minutes: full, settings, env: io.env });
      if (install.length) wanted.install = install;
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      const history = error.unread && error.unread.repository !== undefined ? descends() : [];
      return history.length ? history : [[error.message, ...error.more]];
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
    return descends();
  }

  // settingsOf returns { settings, minutes } of the install that lock --verify computes:
  // settings, the object software-factory of the inputs.json of the run (homeStart of
  // lib/start.cjs), or of the harness report of top outside a run, and minutes, the full-suite
  // limit of those settings, as lock writes them. Settings that cannot be read, or limits of
  // another form, exit 3 with the fix.
  function settingsOf(io, top) {
    const inputs = starts.runId(io, 'lock --verify')
      ? starts.homeStart(io, undefined, undefined, 'lock --verify').inputs : undefined;
    const limit = limits({ inputs, top, env: io.env });
    if (limit.problem) throw new Missing(limit.problem, limit.more, limit.listed);
    const got = repositorySettings.read({ inputs, top, env: io.env });
    if (got.problem) throw new Missing(got.problem, got.more);
    return { settings: got.settings, minutes: limit.minutes.full_suite };
  }

  // verifyPlan returns the findings of lock --verify on build_plan and step_manifest of data,
  // the stored lock: a build-plan version that index.json of store lists with another SHA-256
  // than data records, or that it does not list as one that counts, else the findings of
  // verifyManifest. In a session with qory.step_results, as in Verify, a version that
  // index.json does not list is no finding: qory may write no build plan in the index.json of
  // Verify, and verifyManifest then reads the manifest as written.
  function verifyPlan(data, store, io) {
    const number = isObject(data) && isObject(data.build_plan) ? data.build_plan.version : null;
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
        return isObject(doc) && isObject(doc.criteria) && Number.isInteger(doc.criteria.version)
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
  // the folder of its type, and the folders of earlier pulls and of agents stay. So it pulls,
  // each by number, what criteriaTarget reads (criteriaReads): the questions, each lock, each
  // criteria version that an answer links, and then the target version. The Context reads only
  // the versions that these pulls returned (context.pulled), and in them only the files that
  // index.json lists, never a folder on disk. After the last pull it reads index.json again:
  // when that list needs a version that no pull returned, or the target differs, nothing
  // lifts. A pull that fails throws. Outside a run, the artifact folder is the store.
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
    if (inRun) {
      const reads = criteriaReads(read());
      if (reads.questions !== null) store = pull('questions', reads.questions);
      for (const number of reads.locks) store = pull('acceptance-lock', number);
      for (const number of reads.criteria) store = pull('acceptance-criteria', number);
    }
    const number = criteriaTarget(read(), 'the lock');
    if (number === null) return null;
    if (inRun && !pulled.has(`acceptance-criteria/main/${number}`)) {
      store = pull('acceptance-criteria', number);
    }
    const context = read();
    if (inRun) {
      const again = criteriaReads(context);
      const missing = (type, list) => list.some((one) => !pulled.has(`${type}/main/${one}`));
      if ((again.questions !== null && missing('questions', [again.questions])) ||
        missing('acceptance-lock', again.locks) || missing('acceptance-criteria', again.criteria) ||
        criteriaTarget(context, 'the lock') !== number) {
        throw new Missing('Run `qory artifact pull acceptance-criteria`, then write again.\n' +
          'index.json changed during the pulls.');
      }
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
  // criterion_sha256 and `version` the criteria version that the lock locks; a support file has
  // none of these). io is the io of checks.cjs. The agent must be the writer of the checks,
  // never a developer. A file is writable when each entry at that file is a check of a
  // criterion that the run's cause names (lib/rewrites.cjs, the records of the session in the
  // artifact folder), or, when the criteria version that criteriaTarget returns is newer than
  // the locked one, a check of a criterion whose hash in that version is not the hash of the
  // lock, or that the version does not have, and that the version plans as Tests when it has
  // it. Any other criterion is unchanged, so its file stays locked, and so does a support
  // file, a file with an entry of such a criterion, and every file of no cause when the
  // version cannot be read. fold is the form of a path that the guard compares.
  // shortcut: the guard has no source for the name of the workflow, so this keys on the agent
  // of the role check-writer, as roles.json binds it: the writer of the checks starts only in
  // write-acceptance-checks; replace it when the input of a call has the workflow.
  // shortcut: outside a run, the lift reads the artifact folder, which an agent can write;
  // replace it when the guard reads a store that no agent call can write.
  // shortcut: a pull returns files, and an agent call that rewrites one of them after the pull
  // and before the read is not stopped; replace it when the read checks each file against the
  // SHA-256 of index.json or the pulls make a folder that no agent call can write.
  // shortcut: a forged .qory/build/changes.json can steer what plan-the-build plans, and the
  // guard no longer reads it; keptFiles and lock --verify reject a wrong result, replace it
  // when the record is written where no agent call can write.
  function writable({ io, agent, checks, fold }) {
    if (!Array.isArray(checks) || !checks.length) return [];
    if (agent !== agentOf(homeOf(io.plugin), WRITER_ROLE, WRITER)) return [];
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
      fill: fillLock, gate, stored: relocked, writable, refused, source: pinnedSource,
      relocks },
    // The step manifest of a lock and the test of its rules, which the tests call alone.
    manifest: { of: manifestOf, problem: manifestProblem },
  };
};

// The role, for the test that lib/roles.cjs checks the name of its agent.
module.exports.WRITER_ROLE = WRITER_ROLE;
