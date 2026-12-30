// changes: the criteria that changed since the newest acceptance lock, for the workflows that
// redo only what a change touches. It reads the lock that counts as lock --verify does, pulls
// the criteria version that lock locks, compares it with the criteria version that
// criteriaTarget returns (lib/build.cjs), prints the ids and writes
// .qory/build/changes.json in the working folder:
//   { mode, lock, criteria, target, changed, added, removed, unchanged, caused, tests, leaves,
//     paths, commands, feedback, scenarios }
// mode is `changes` or `none` when a lock and a build plan count, else `full`, as also for a
// work item with no acceptance criteria (changeDescription of lib/build.cjs), with `reason`,
// `target` when a criteria version counts, and, when a person's comment asks for other words
// of a criterion, `feedback`; no other member. lock is the number of the lock, criteria
// its criteria version and
// target the version that the run compares it with. changed also has each criterion that the
// two versions have alike and the newest build plan quotes with other words, or, after a
// member undid its record, not at all. removed also has each criterion that the target has
// as removed, after a member undid its record, and that the newest build plan quotes.
// caused lists the
// criteria planned as Tests that a cause of the run names, as step begin of the step checks
// records them
// (lib/rewrites.cjs): an open finding, such as one of Verify, a run_again point of a request
// for changes or a fix point of feedback, each by its id or the file of its locked check, a
// member's pick of the second option of a record of a change of a check, a step checks
// that failed after the run stored the lock, or a file that also has the check of a criterion of
// leaves. tests lists the changed and added
// criteria planned as Tests, which need a new check, and those of caused, whose checks the
// writer writes again; with caused, mode is changes, also when no criterion changed. leaves
// lists the criteria of the lock
// that the target does not plan as Tests, whose checks leave the draft. paths lists the
// check files of the changed Tests criteria, each as the lock lists it, except a path that
// another locked check has too. commands lists the criteria of each check of
// the lock whose command or format is not that of the targeted row of its path in the newest
// build plan, the command filled with the path (checkRow of lib/plan.cjs), and `app start` for
// a lock whose app start lacks the install command of the run (staleStart of the type
// acceptance-lock). The run locks such a lock again, also with no criterion that changed; mode
// stays as the criteria give it. feedback lists the criteria planned as Tests whose words a
// person's comment asks to change: the `item` of each fix point of the newest feedback that
// Build has not built (openFixes of lib/feedback.cjs), until the newest questions have a later
// word on that criterion, as feedbackAsks reads it. plan-implementation then starts its planner,
// which changes those words, also with no criterion that changed; mode stays as the criteria
// give it, so write-acceptance-checks writes no check for it. The workflows print it, and the
// check of a
// build plan in a session reads it; the tool guard reads none of it: `lock.writable` of the
// type acceptance-lock decides the lift from the lock, the criteria and the causes of the run
// (lib/rewrites.cjs).
// Under "Checks to write:", a line "Locked check of <criterion>: <file>" gives the file of each
// check that the lock has of such a criterion. Under the "Fix first:" line of a locked check that
// is wrong, a line "Why:" has the whole reason, and a line "Report:" the path of the file that
// has the developer's report (developerReport of lib/rewrites.cjs), when there is one.
// scenarios is there only when a criterion that a demo shows changed and plan-implementation
// brought no demo scenarios in line with the target yet: a group, as criterionGroups of
// lib/amended.cjs returns one, with the points of the criteria that changed since the lock.
// decision, the newest note that a criteria version after the lock is linked to, links the
// demo scenarios too, or no later step reads them. With no such note, there is no decision and
// no line "Scenarios to check:": the record of a reworded criterion links them then.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { FILE } = require('../lib/change-record.cjs');
const git = require('../lib/git.cjs');
// The kinds of a record of a change of this module, for a run with no registry.
const OWN_KINDS = require('../change-kinds.json');

// The start of the line of the criteria whose words a person's comment asks to change.
const FEEDBACK = 'Feedback changes';
// The entry of commands for a lock whose app start lacks the install command.
const APP_START = 'app start';
// The start of the change of a point that adds or removes a criterion, before its item.
const WHAT = { add: 'Add ', remove: 'Remove ' };

module.exports = (lib) => {
  const starts = require('../lib/start.cjs')(lib);
  const rewrites = require('../lib/rewrites.cjs')(lib);
  const { fetcher } = require('../lib/stored-locks.cjs')(lib);
  const {
    Context, Missing, artifactFolder, changeDescription, commandsOf, countedOf, criteria,
    criteriaDiff, criteriaFile, criteriaTarget, liveIn, lockReader, readFile, writeJson,
  } = lib;

  // pathOf returns the path of a listed file of the lock below the working folder.
  const pathOf = (file) => (file.folder ? `${file.folder}/${file.path}` : file.path);

  // criteriaText returns the text of the criteria version number in store, a folder that
  // qory artifact pull filled. A text with no criteria exits 3: criteriaDiff counts each id of
  // the other text as added or removed against it.
  function criteriaText(store, number) {
    const file = criteriaFile({ store }, number);
    if (file === null) {
      throw new Missing(`Pull version ${number} of the acceptance criteria, then run changes ` +
        `again.`, [`The folder has no acceptance-criteria/main/v${number}/` +
        'acceptance-criteria.json.']);
    }
    const text = readFile(file, `acceptance-criteria version ${number}`).replace(/\r\n?/g, '\n');
    if (!criteria(text).length) {
      throw new Missing(`Pull version ${number} of the acceptance criteria again, then run ` +
        'changes again.', ['The file has no criteria.']);
    }
    return text;
  }

  // indexedSha returns the SHA-256 that index.json in store lists for acceptance-criteria.json
  // of criteria version number, or null when it lists none.
  function indexedSha(store, number) {
    try {
      const index = JSON.parse(fs.readFileSync(path.join(store, 'index.json'), 'utf8'));
      const artifact = index.artifacts.find((one) => one.type === 'acceptance-criteria' &&
        (one.name || 'main') === 'main');
      const file = artifact.versions.find((one) => one.number === number).files
        .find((one) => one.filename === 'acceptance-criteria.json');
      return typeof file.sha256 === 'string' ? file.sha256.toLowerCase() : null;
    } catch {
      return null;
    }
  }

  // memberWord reports whether a member changed the criterion item after since, a time in
  // milliseconds: a criteria version that counts, which a person stored after since or which
  // a run linked to a member's note or answer of a time after since, has the criterion with
  // another hash than the version that counts before it, or lacks it. The planner then never
  // rewords over the member's words. A version whose criteria cannot be read, or the one
  // before it, counts as such a change. A version that a record links has no `decision`: its
  // record is the later word.
  function memberWord(context, item, since) {
    const versions = context.counts('acceptance-criteria').slice()
      .sort((a, b) => a.number - b.number);
    const hash = (version) => {
      const hashes = lib.hashesOf(context, version.number);
      return hashes === null ? null : String(lib.hashOf(hashes, item));
    };
    return versions.some((version, place) => {
      const person = lib.isObject(version.writer) && version.writer.kind === 'person';
      const linked = typeof version.decision === 'string' && version.decision !== '';
      if (!place || (!person && !linked)) return false;
      if (!(lib.timeOf(person ? version.at : version.decision_at ?? version.at) > since)) {
        return false;
      }
      const [now, was] = [hash(version), hash(versions[place - 1])];
      return now === null || was === null || now !== was;
    });
  }

  // feedbackAsks returns { ids, lines } of the fix points of the newest feedback that change
  // the words of a criterion of live, the live criteria of the target: each point that Build
  // has not built, with the output acceptance-criteria and the item of a criterion planned as
  // Tests, or with `criterion: add` and an item that no live criterion has. The line of a
  // point with `criterion` starts with "Add <item>: " or "Remove <item>: ". ids has those
  // criteria, and lines the "Fix first:" line of each point, as `feedback
  // points` prints it. A point counts until the newest questions have a later word on its
  // criterion than its source: a record of a change of a kind that opens a criterion, which
  // a run decided after the time of the source, also one that a member undid, or a member's
  // answer to a question about the criterion after that time. A withdrawn question is no word.
  // For a point that adds a criterion, only the answer is such a word.
  // A member's change of the criterion after that time is a later word too, as memberWord
  // reads it. The questions, the criteria versions and the build ledger are read only when a
  // point has such an item, so that a run with no such point reads none of them.
  function feedbackAsks(io, context, live) {
    const data = lib.storedFeedback(context);
    const tests = new Set(live.filter((one) => one.check === 'Tests').map((one) => one.id));
    // A point that adds a criterion (`criterion: add`) counts while no live criterion of the
    // target has its item, whatever record the questions have.
    const has = new Set(live.map((one) => one.id));
    const asking = new Set(data.points.filter((point) =>
      point.output === 'acceptance-criteria' && (point.criterion === 'add'
        ? typeof point.item === 'string' && !has.has(point.item) : tests.has(point.item)))
      .map((point) => point.id));
    if (!asking.size) return { ids: [], lines: [] };
    const newest = context.newest('questions', 'questions.json');
    const questions = newest ? lib.parseJson(newest.text, `questions version ${newest.number}`,
      'questions').questions.filter(lib.isObject) : [];
    const opening = lib.changeKindsOf(io.plugin, OWN_KINDS).filter((kind) => kind.opens === true)
      .map((kind) => kind.kind);
    // A record ends no point that adds a criterion: Qory Apiary links a version only to a
    // record of the run that pushed it, so after a failed push of the record, the record of a
    // later run leaves the target without the criterion until that run pushes the criteria.
    const later = (point, since) => questions.some((one) => one.state !== 'withdrawn' &&
      lib.isObject(one.about) && one.about.type === 'acceptance-criteria' &&
      one.about.item === point.item &&
      ((point.criterion !== 'add' && lib.isObject(one.decision) &&
        opening.includes(one.decision.changed) && lib.timeOf(one.decision.at) > since) ||
       (lib.isObject(one.answer) && lib.timeOf(one.answer.at) > since)));
    const heads = starts.headsOf(io, 'changes');
    const points = lib.openFixes(context, data, heads).filter((point) => {
      const source = data.sources.find((one) => one.id === point.source);
      // A point with `criterion` has ended once a person approved the criteria after its
      // comment, as the limit counts it (gateApproved of lib/criteria-limit.cjs).
      if (point.criterion && source &&
        !(lib.timeOf(source.at) > lib.gateApproved(context))) return false;
      return asking.has(point.id) && source && !later(point, lib.timeOf(source.at)) &&
        !memberWord(context, point.item, lib.timeOf(source.at));
    });
    return { ids: [...new Set(points.map((point) => point.item))],
      lines: points.map((point) => `Fix first: ${point.id}: ${WHAT[point.criterion] || ''}` +
        `${point.criterion ? `${point.item}: ` : ''}${point.change}`) };
  }

  // fullAsks returns what feedbackAsks returns for a full run, which has no lock that counts
  // or no build plan: the live criteria are those of the version that criteriaTarget returns,
  // read in the artifact folder. With no such version, or one that cannot be read, it has
  // none, and the developer gets the fix point.
  // shortcut: it reads the criteria in the artifact folder as they are, not a pulled copy,
  // because a full run has no pull of a lock to compare the file with; a file that an agent
  // wrote there can only add or drop a line, and the limit on the criteria checks the push.
  // target is that version, or null: the version that the plan of a full run is made for,
  // which is not the newest version when a run stored one that does not count.
  function fullAsks(io) {
    let target = null;
    try {
      const context = new Context(artifactFolder(io), 'check', io.home);
      // With no target, criteriaText finds no file to read.
      target = criteriaTarget(context, 'the changes');
      return { ...feedbackAsks(io, context, liveIn(criteriaText(artifactFolder(io), target))),
        target };
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return { ids: [], lines: [], target };
    }
  }

  // fastRun reports whether the run of io is on the fast track, whose approved proposal is the
  // plan of the checks: that of qory.start_artifacts in the inputs.json of the harness home,
  // with its member track (fastPlan of lib/plan.cjs). Outside a run it is false.
  function fastRun(io) {
    if (!starts.runId(io, 'run changes')) return false;
    const { start } = starts.homeStart(io, undefined, undefined, 'run changes');
    return Boolean(start.artifacts &&
      lib.fastPlan(new Context(start.artifacts, 'check', io.home), start.track));
  }

  // scenariosOf returns the member scenarios for the criteria texts before, of the version was,
  // and after, of target, or null.
  function scenariosOf(context, before, after, was, target) {
    const versions = context.counts('acceptance-criteria');
    const { at } = versions.find((one) => one.number === target) || {};
    if (context.counted('demo-scenarios') === null || context.counts('demo-scenarios')
      .some((one) => lib.isObject(one.writer) && one.writer.workflow === 'plan-implementation' &&
        lib.timeOf(one.at) >= lib.timeOf(at))) return null;
    const points = lib.demoPoints(context, before, after);
    if (!points.length) return null;
    const linked = versions.filter((one) => one.number > was && one.number <= target &&
      typeof one.decision === 'string').sort((a, b) => b.number - a.number)[0];
    return { ...(linked ? { decision: linked.decision } : {}), output: 'demo-scenarios', points };
  }

  function run(io) {
    const { lockType, readLock, pull, workingFolder } = lockReader;
    const def = lockType(io);
    const out = path.join(workingFolder(io, def, 'changes'), FILE);
    const done = (record, lines, last) => {
      writeJson(out, record, '.qory/build/');
      io.print(lines, last);
      return 0;
    };
    // The mode is full when nothing is locked, or no build plan, nor on the fast track the
    // approved proposal, exists to keep.
    // shortcut: with no lock that counts, the run redoes every criterion, because there is
    // no locked criteria version to compare with; replace it when a run can name a base.
    // A full run lists the criteria of feedbackAsks too, so that the planner changes their
    // words while it plans every criterion.
    const full = (reason) => {
      const asks = fullAsks(io);
      return done({ mode: 'full', reason, ...(asks.target === null ? {} : { target: asks.target }),
        ...(asks.ids.length ? { feedback: asks.ids } : {}) },
        asks.ids.length ? [`${FEEDBACK}: ${asks.ids.join(', ')}.`, ...asks.lines] : [],
        `Full run: ${reason}.`);
    };
    const described = changeDescription(new Context(artifactFolder(io), 'check', io.home));
    if (described !== null) {
      return full('the work item has no acceptance criteria, so the build follows ' +
        `change-description version ${described}`);
    }
    // It pulls the lock, and writes it to the cache of the lock, so a cache that an agent's
    // process wrote cannot change the mode.
    const lock = readLock(io, def, null, 'run changes', { fresh: true });
    if (!lock.version) return full('no acceptance lock counts, so every criterion is new');
    if (lock.differs) {
      throw new Missing(`Pull ${lock.what} again: the stored ${def.main} differs from ` +
        'index.json.');
    }
    const context = new Context(artifactFolder(io), 'check', io.home);
    context.fetch = fetcher(io, 'run changes');
    if (!countedOf(context, 'build-plan').length && !fastRun(io)) {
      return full('the work item has no build plan, so every criterion is new');
    }
    // A lock whose commit HEAD does not descend from, such as the commit of a session whose
    // push failed, counts as none, as a row of the build ledger does (lib/ledger.cjs).
    if (!git.descends(io.cwd, io.env, lock.data.commit, git.head(io.cwd, io.env))) {
      return full(`HEAD does not descend from the commit of ${lock.what}, so every criterion ` +
        'is new');
    }
    // shortcut: in a run, criteriaTarget reads the index.json of the artifact folder as it
    // is, not a pulled copy, so a file that an agent wrote there can move the target. changedRows of build-plan runs only in a session check,
    // where it compares the lock and target of the record with those that the check reads; a
    // push has no record. Replace it when criteriaTarget reads a pulled store.
    const target = criteriaTarget(context, 'the changes');
    if (target === null) return full('no version of the acceptance criteria is approved');
    const was = lock.data.criteria.version;
    // In a run, both criteria versions are pulled, so that a file in the artifact folder that
    // an agent wrote cannot change the diff. A version never changes, so the folder of its pull
    // is kept in the cache of the lock; a process of an agent can write the cache or the
    // folder, so a kept folder counts only while its file has the SHA-256 that index.json of
    // the pull of the lock above lists for the version, else the version is pulled again.
    const inRun = Boolean(starts.runId(io, 'run changes'));
    const pulled = (number) => lockReader.cached(io, `pull/acceptance-criteria/v${number}`,
      () => pull(io, 'acceptance-criteria', number, 'run changes'), 'run changes',
      { load: (store) => {
        const file = typeof store === 'string' ? criteriaFile({ store }, number) : null;
        const want = indexedSha(lock.store, number);
        if (file === null || want === null || want !== crypto.createHash('sha256')
          .update(fs.readFileSync(file)).digest('hex')) {
          throw new Missing('The kept version differs from index.json.');
        }
        return store;
      } });
    const textOf = (number) => criteriaText(inRun ? pulled(number) : artifactFolder(io), number);
    const after = textOf(target);
    const before = was === target ? after : textOf(was);
    const diff = criteriaDiff(before, after);
    const live = liveIn(after);
    // A criterion that the lock and the target have alike, and that the newest build plan
    // quotes with other words, counts as changed: the plan was made for words that the
    // criteria no longer have, such as those of a change that a member undid after the
    // plan and before a new lock. It counts until a build plan quotes the words of the
    // target, so the plan that follows them ends it. For a criterion whose record a member
    // undid (undoes of lib/build.cjs), the plan also counts when it does not follow the
    // undo: such a criterion that the newest build plan does not quote counts as changed,
    // since the plan was made while it was removed, and one that the target has as removed
    // and the plan quotes counts as removed, since the plan was made while a run had added
    // it.
    const plan = context.newest('build-plan', 'build-plan.md');
    const quoted = plan ? lib.quotedIds(plan.text) : new Set();
    const asked = plan ? context.newest('questions', 'questions.json') : null;
    const undone = new Set((asked ? lib.parseJson(asked.text,
      `questions version ${asked.number}`, 'questions').questions : [])
      .filter((one) => lib.undoes(context, one)).map((one) => one.about.item));
    for (const one of plan ? live.filter((each) => diff.unchanged.includes(each.id)) : []) {
      const moved = () => {
        diff.unchanged = diff.unchanged.filter((id) => id !== one.id);
        diff.changed = [...diff.changed.filter((id) => id !== one.id), one.id];
      };
      if (undone.has(one.id) && !quoted.has(one.id)) moved();
      lib.wrongQuotes({ find: moved }, plan.text, new Map([[one.id, one]]), 'the build plan');
    }
    const gone = criteria(after).filter((one) => one.removed && undone.has(one.id) &&
      quoted.has(one.id) && !diff.removed.includes(one.id)).map((one) => one.id);
    diff.removed = [...diff.removed, ...new Set(gone)];
    const order = live.map((one) => one.id);
    diff.changed.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const touched = new Set([...diff.changed, ...diff.added]);
    // In a run, the causes are read as step begin of the step checks reads them: the open
    // findings in the run's inputs folder, which the inputs.json of the harness home names
    // (runInputs of lib/start.cjs), the newest verdict of the work item, and the fix points of
    // feedback that are about a check. After a step checks that failed with the lock stored, the
    // checks that the lock changed are causes, and each run_again point of the verdict is a line
    // for them, also one that names no criterion.
    // After step begin checks, the row of the failed step is no longer the newest one, so a
    // second call reads the causes of that step from the record of input causes that step
    // begin wrote: each one that no finding or point names.
    const locks = inRun && rewrites.lockedChecks(io, artifactFolder(io), 'changes', lock.data);
    const open = inRun ? rewrites.openCauses(io, starts.runInputs(starts.homeStart(io, undefined,
      undefined, 'run changes').start), locks) : [];
    const fixes = inRun ? rewrites.feedbackCauses(io, artifactFolder(io), locks, 'changes') : [];
    const shared = inRun ? rewrites.sharedCauses(lock.data.checks, after) : [];
    let left = inRun ? rewrites.unfinished(io, artifactFolder(io), lock.number, lock.data) : [];
    const recorded = inRun && !left.length ? rewrites.inputIds(artifactFolder(io), io.env)
      : null;
    if (recorded) {
      const known = new Set([...open, ...fixes, ...shared,
        ...rewrites.pointCauses(io, artifactFolder(io), false, locks)]
        .flatMap((one) => one.ids));
      const ids = recorded.filter((id) => !known.has(id));
      if (ids.length) left = [{ ids, line: rewrites.unfinishedLine(lock.number) }];
    }
    const sources = inRun ? [...open,
      ...rewrites.pointCauses(io, artifactFolder(io), left.length > 0, locks)
        .map((one) => (one.ids.length ? one : { ...one, ids: left[0].ids })),
      ...fixes, ...shared, ...left] : [];
    const named = new Set(sources.flatMap((one) => one.ids));
    const caused = live.filter((one) => one.check === 'Tests' && named.has(one.id) &&
      !touched.has(one.id)).map((one) => one.id);
    // The "Fix first:" line of each finding or point that names a cause, so the writer knows
    // what is wrong with each check.
    const reasons = [...new Set(sources.filter((one) =>
      one.ids.some((id) => caused.includes(id))).map((one) => one.line))];
    const report = reasons.some((line) => line.whole)
      ? rewrites.developerReport(context, artifactFolder(io)) : null;
    const why = reasons.map((line) => (report && line.whole
      ? { ...line, whole: `${line.whole}\nReport: ${report}` } : line));
    const tests = live.filter((one) => one.check === 'Tests' && (touched.has(one.id) ||
      named.has(one.id))).map((one) => one.id);
    const planned = new Set(live.filter((one) => one.check === 'Tests').map((one) => one.id));
    const locked = lock.data.checks.map((check) => check.criterion);
    const leaves = [...new Set(locked.filter((id) => !planned.has(id)))];
    // A path that a check of another criterion has too is no path to lift:
    // the file has tests of a criterion that did not change.
    const rewrite = new Set(diff.changed.filter((id) => planned.has(id)));
    const kept = new Set(lock.files.filter((file) => !rewrite.has(file.entry.criterion))
      .map(pathOf));
    const paths = [...new Set(lock.files.filter((file) => rewrite.has(file.entry.criterion))
      .map(pathOf))].filter((one) => !kept.has(one));
    // The command and the format of each check are compared as text with those of the
    // targeted row of its path in the newest build plan; a path of no row or of two rows, or
    // a row with no command, builds none, and no new lock would change it.
    const table = plan ? { version: plan.number, commands: commandsOf(plan.text) } : null;
    const commands = [...new Set(lock.data.checks.filter((check) => {
      const got = table ? lib.checkRow(table, check) : {};
      return Boolean(got.command) && (got.command !== check.command ||
        got.row.format !== check.format);
    }).map((check) => check.criterion))];
    if (def.lock.staleStart(lock.data, io, 'run changes')) commands.push(APP_START);
    const none = !diff.changed.length && !diff.added.length && !diff.removed.length &&
      !caused.length;
    const asks = feedbackAsks(io, context, live);
    const scenarios = scenariosOf(context, before, after, was, target);
    const record = { mode: none ? 'none' : 'changes', lock: lock.number, criteria: was, target,
      changed: diff.changed, added: diff.added, removed: diff.removed,
      unchanged: diff.unchanged, caused, tests, leaves, paths, commands, feedback: asks.ids,
      ...(scenarios ? { scenarios } : {}) };
    const words = `acceptance-lock version ${lock.number}`;
    // The file of the locked check, since a targeted row of the proposal can list another one.
    const files = tests.flatMap((id) => lock.data.checks.filter((one) => one.criterion === id)
      .map((one) => `Locked check of ${id}: ${rewrites.nameOf(one)}`));
    const under = { 'Causes of the run': why, 'Checks to write': files,
      [FEEDBACK]: asks.lines };
    const listed = (rows) => rows.filter(([, ids]) => ids.length).flatMap(([name, ids]) =>
      [`${name}: ${ids.join(', ')}.`, ...(under[name] || [])]);
    if (none) {
      return done(record, listed([['Commands to lock again', commands], [FEEDBACK, asks.ids]]),
        `No criterion changed since ${words}.`);
    }
    const lines = listed([['Changed', diff.changed], ['Added', diff.added],
      ['Removed', diff.removed], ['Causes of the run', caused], ['Checks to write', tests],
      ['Checks to drop', leaves], ['Commands to lock again', commands], [FEEDBACK, asks.ids],
      ['Scenarios to check', scenarios && scenarios.decision
        ? [...new Set(scenarios.points.map((point) => point.id))] : []]]);
    return done(record, lines, `Changes since ${words}: ${diff.changed.length} changed, ` +
      `${diff.added.length} added, ${diff.removed.length} removed.`);
  }

  return {
    changes: {
      usage: ['changes'],
      args: (io, what, rest) => (what !== undefined || rest.length
        ? 'Give changes no argument.' : null),
      run,
    },
  };
};
