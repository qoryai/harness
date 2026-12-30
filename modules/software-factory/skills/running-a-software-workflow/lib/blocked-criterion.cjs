// A criterion that the agent of the role planner, check-writer, developer or debugger cannot
// meet as approved: the report of the agent has the line "Blocked: needs a change to
// criterion <ac-N>: <the change>". Each such criterion needs one question with the three
// answers that lib/ac-question.cjs checks, and an `answer` point on it. So does each criterion
// of a line "Blocked: criterion <ac-N> contradicts <base>: <the wording>" of the planner: a
// newer change on the base branch contradicts it. A member's answer that
// such an agent cannot follow, nor meet another way: the line "Blocked: needs a change to the
// answer of <question id>: <what blocks it>". The run asks one new question whose follows
// lists that question, and it needs an `answer` point on it. The check at the end finds a
// session that ends with such a line and no points.json. It finds each check of
// an unchanged criterion that the newest lock of a run changed since the newest lock that has
// an approval, which it reads from the lock versions of the artifact folder (relocked), and
// each criterion whose check passed on the start commit, which the done row checks of the
// build ledger has, unless a fresh pull lists the description of a change request (claims),
// that no record of a change in the questions has. `check questions` finds these two as well
// (due), so that the session records them before the review. Neither rests on a report or
// on a file that an agent of the session can write. A Blocked: line in any other form matches
// neither line, and no check finds it.
//
// Where a later run of the plan can make the change, the run asks no member: the stage goes
// back to its first workflow (running-a-software-workflow, "Back to the plan"). GO_BACK
// lists the workflows and their roles. A session of write-acceptance-checks records the
// go_back point of its check writer, and a session of resolve-conflicts that of its
// developer, for the start of Build, so the check at the end asks for that point in place of
// the answer point. For the other causes, a session of implement-plan records no verdict,
// and the next session, of review-implementation, records the point with the verb go-back,
// as a session of review-fast-track does for a locked check that is wrong, so neither check
// asks for a point for a line of a developer or the debugger there. In a session of any other
// workflow, or of one that the checks cannot read, each line keeps its question.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The roles of Build whose agent's line ends the run with the question, each with the agent
// of software-factory that fills it, and each report as .reports/<agent>-<n>.md of the
// artifact folder: the planner and the check writer of plan-implementation and
// write-acceptance-checks, and the developer and the debugger of implement-plan.
const ROLES = [['planner', 'build-planner'], ['check-writer', 'acceptance-check-writer'],
  ['developer', 'software-developer'], ['debugger', 'software-debugger']];
// The roles whose line sends the stage back to the plan, by the workflow of the session, and
// whether that session records the go_back point.
const GO_BACK = {
  'write-acceptance-checks': { roles: ['check-writer'], records: true },
  'resolve-conflicts': { roles: ['developer'], records: true },
  'implement-plan': { roles: ['developer', 'debugger'], records: false },
  'review-implementation': { roles: ['developer', 'debugger'], records: false },
};
// The list of screens of a review session, and the points of go-back (verbs/built.cjs).
const SCREEN_LIST = path.join('.notes', 'screen-files.txt');
const GO_BACK_POINTS = path.join('.reports', 'go-back.json');
// The workflows that review the change of a loop of Build.
const REVIEWS = ['review-implementation', 'review-fast-track'];
// The workflow of the fast track.
const FAST_TRACK = 'implement-fast-track';
const REPORT = /^([a-z0-9][a-z0-9-]*)-([0-9]{1,9})\.md$/;
// The line on a criterion, in its shape: a line in any other shape is read as it stands, and
// asks for no point.
const LINE = /^Blocked: needs a change to criterion `?(ac-[1-9][0-9]*)`?: \S/gm;
// The line on a criterion that a newer change on the base branch contradicts, one per criterion,
// with the name of that branch: git allows no space and no colon in it.
const CONTRADICTS = /^Blocked: criterion `?(ac-[1-9][0-9]*)`? contradicts `?([^\s:`]+)`?: \S/gm;
// The line of an answer, with the question id of the points of core (types/points.cjs).
const ANSWER = /^Blocked: needs a change to the answer of `?([a-z0-9-]{1,32})`?: \S/gm;
// The kinds of a record of a change of this module, for an end check with no registry.
const OWN_KINDS = require('../change-kinds.json');

module.exports = (lib) => {
  const { isObject } = lib;
  const { agentOf, homeOf } = require('./roles.cjs')(lib);
  const { keeps, rewritten } = require('./kept-checks.cjs');
  const { sameTests } = require('./own-tests.cjs')(lib);
  const locks = require('./stored-locks.cjs')(lib);
  const facts = require('../verbs/built.cjs').facts(lib);
  const starts = require('./start.cjs')(lib);

  // goBack returns { roles, records, name } of GO_BACK for the workflow of the session,
  // qory.workflow.name of inputs.json in home, the harness home. With no home, or with an
  // inputs.json that cannot be read or has no such name, no role goes back, so each line keeps
  // its question.
  // name is that workflow, or null when it is not known.
  function goBack(home) {
    const none = { roles: [], records: false, name: null };
    if (!home) return none;
    try {
      const { qory } = JSON.parse(fs.readFileSync(path.join(home, 'inputs.json'), 'utf8'));
      const { name } = qory.workflow;
      if (typeof name !== 'string') return none;
      return Object.hasOwn(GO_BACK, name) ? { ...GO_BACK[name], name } : { ...none, name };
    } catch {
      return none;
    }
  }

  // asking returns the roles of ROLES whose line of form ends the run with a question in the
  // session of home: each role that does not go back. On the fast track no run
  // changes a criterion on its own, so there the developer's line on a criterion ends the run as
  // "Failures" lists.
  const asking = (home, form) => {
    const back = goBack(home);
    return ROLES.map(([role]) => role).filter((role) => !back.roles.includes(role) &&
      !(form === LINE && back.name === FAST_TRACK && role === 'developer'));
  };

  // blocked returns each criterion of a Blocked: line in the newest report of the agent of
  // each role of roles, as newestReports reads them, with { name, base }, the name of that
  // report and the base branch of a line of CONTRADICTS: a later start of the agent that meets
  // the criterion ends its line. With form ANSWER, it returns the question ids of the lines on
  // an answer.
  function blocked(root, home, form = LINE, roles = ROLES.map(([role]) => role)) {
    const out = new Map();
    for (const { name, text } of newestReports(root, home, roles)) {
      for (const [, item, base] of text.matchAll(form)) {
        if (!out.has(item)) out.set(item, { name, base });
      }
    }
    return out;
  }

  // blockedCriteria returns blocked for the lines of LINE and of CONTRADICTS, which wins on one
  // criterion: only the planner writes it, and its report comes first.
  const blockedCriteria = (root, home) =>
    new Map([...blocked(root, home), ...blocked(root, home, CONTRADICTS)]);

  // newestReports returns { name, text } of the newest report of the agent of each role of
  // ROLES in root, as roles.json of home binds it, in the order of ROLES, once for an agent of
  // two roles. With roles, only the roles of that list count. With no home, the agents of the
  // roles are not known, so the reports of every agent count, in the order of the names: no
  // bind can hide a line from the check.
  function newestReports(root, home, roles = null) {
    const out = [];
    let names;
    try {
      names = fs.readdirSync(path.join(root, '.reports'));
    } catch {
      return out;
    }
    const listed = ROLES.filter(([role]) => !roles || roles.includes(role));
    const wanted = home ? listed.map(([role, agent]) => agentOf(home, role, agent)) : null;
    const byAgent = new Map();
    for (const name of names) {
      const found = REPORT.exec(name);
      if (!found) continue;
      if (!byAgent.has(found[1])) byAgent.set(found[1], []);
      byAgent.get(found[1]).push({ name, number: Number(found[2]) });
    }
    for (const agent of wanted ? [...new Set(wanted)] : [...byAgent.keys()].sort()) {
      if (!byAgent.has(agent)) continue;
      const { name } = byAgent.get(agent).sort((a, b) => a.number - b.number).at(-1);
      try {
        out.push({ name, text: fs.readFileSync(path.join(root, '.reports', name), 'utf8') });
      } catch {
        continue;
      }
    }
    return out;
  }

  // faulted runs read, which reads stored versions as lib/stored-locks.cjs does, and returns
  // what it returns, or [{ fault }] with the lines of a read that exits 3: the end check
  // shows them as a result, so a version that cannot be read never reads as no change.
  function faulted(read) {
    try {
      return read();
    } catch (error) {
      if (!(error instanceof lib.Missing)) throw error;
      return [{ fault: [error.message, ...(error.more || [])].join('\n') }];
    }
  }

  // relocked returns { id, at, kind } for each criterion that did not change and whose check
  // in the lock that counts differs from that of the baseline: a change of the kind check.
  // A check whose file changed only in the tests of other criteria is no such change, as
  // sameTests of lib/own-tests.cjs tells it.
  // The baseline is the lock that the newest stored verification ran on (baseline of
  // lib/stored-locks.cjs): Verify ran its checks. Both locks are
  // read from pulls of this call in a run. A lock of an earlier round of the same Build,
  // which no verification ran on, is no baseline, and a fix of it is the run's own redo,
  // with no record. at is the time at which the check last changed: that of the oldest lock,
  // going back from the lock that counts, that still has the same check.
  // With no verification, with no lock stored since the baseline, or with a lock that a
  // person wrote as the one that counts, no change is due.
  const relocked = (io, verb) => faulted(() => {
    const lock = locks.counted(io, verb);
    if (!lock || !(isObject(lock.entry.writer) && lock.entry.writer.kind === 'run')) return [];
    const base = locks.baseline(io, lock, verb, true);
    if (!base || base.number === lock.number) return [];
    // same reports whether data, an older lock, has each check of id of the lock that counts.
    const same = (data, id) => lock.data.checks
      .filter((one) => isObject(one) && one.criterion === id)
      .every((check) => data.checks.some((one) => isObject(one) && one.criterion === id &&
        (keeps(one, check) || sameTests(io, data, lock.data, one, check))));
    const changedAt = (id) => {
      let { at } = lock.entry;
      for (const one of locks.between(io, lock, base, verb)) {
        if (!same(one.data, id)) break;
        ({ at } = one);
      }
      return Date.parse(at);
    };
    // rewritten gives criteria of both lists alone, so each list has checks from there on.
    return rewritten(base.data.checks, lock.data.checks)
      .filter((id) => !same(base.data, id))
      .map((id) => ({ id: String(id).toLowerCase(), at: changedAt(id), kind: 'check' }));
  });

  // ledgerRows returns the rows of the build ledger of the session of io: those of
  // .reports/build-ledger.json in io.root, which resume and each step call of the session
  // write and the tool guard keeps from every other write, else those of the newest stored
  // version, as newestDoc of lib/stored-locks.cjs reads it, else none.
  function ledgerRows(io, verb) {
    const rows = (data) => (isObject(data) && Array.isArray(data.steps)
      ? data.steps.filter(isObject) : null);
    let own = null;
    try {
      own = rows(JSON.parse(fs.readFileSync(path.join(io.root, '.reports',
        'build-ledger.json'), 'utf8')));
    } catch {
      own = null;
    }
    return own || rows(locks.newestDoc(io, 'build-ledger', 'build-ledger.json', verb)) || [];
  }

  // claims returns { id, at, kind } for each criterion that the start commit already meets: a
  // change of the kind already_met. The fact is the member already_met of the newest done row
  // checks of the build ledger (ledgerRows): step end checks done writes there each criterion
  // whose locked checks passed in run locked on the start commit (lib/ledger.cjs,
  // startResults), after the clean check review that the step needs. at is the end of that
  // row. No report counts: the writer's line about such a check is for the check reviewer.
  // The row stays the newest done one in a later session and in the next round, so the
  // record stays due until it exists. A work item that was taken in from a change request has
  // none: the person's code was there before Build. That is read from index.json of a fresh
  // pull in a run, as newestDoc of lib/stored-locks.cjs reads a type, never from the one of
  // the session, which an agent can write.
  const claims = (io, verb) => faulted(() => {
    const row = ledgerRows(io, verb).findLast((one) => one.id === 'checks' && one.state === 'done');
    const met = row && Array.isArray(row.already_met)
      ? row.already_met.filter((id) => typeof id === 'string') : [];
    if (!met.length) return [];
    const store = lib.runId(io, verb)
      ? lib.lockReader.pull(io, 'change-description', null, verb) : lib.artifactFolder(io);
    if (lib.takenIn(new lib.Context(store, 'check', null)) !== null) return [];
    const at = Date.parse(row.ended_at);
    return met.map((id) => ({ id: id.toLowerCase(), at, kind: 'already_met' }));
  });

  // records returns the questions of root that are records of a change, in any state, as
  // lib/change-records.cjs of core tells them by kinds, the kinds of the registry. It reads
  // questions.json at the top of root, the draft that the run pushes, else the newest version
  // in the store.
  function records(root, kinds) {
    let text = null;
    try {
      text = fs.readFileSync(path.join(root, 'questions.json'), 'utf8');
    } catch {
      try {
        const folder = path.join(root, 'questions', 'main');
        const newest = fs.readdirSync(folder).map((one) => /^v([0-9]{1,9})$/.exec(one))
          .filter(Boolean).sort((a, b) => Number(b[1]) - Number(a[1]))[0];
        if (newest) {
          text = fs.readFileSync(path.join(folder, newest[0], 'questions.json'), 'utf8');
        }
      } catch {
        text = null;
      }
    }
    try {
      const data = JSON.parse(text || '{}');
      return (Array.isArray(data.questions) ? data.questions : [])
        .filter((one) => lib.isChangeRecord(one, kinds));
    } catch {
      return [];
    }
  }

  // covers reports whether record is the record of change, an item of relocked or claims: a
  // record that follows the question id, or whose about.item is the criterion id, with the
  // kind of the change in decision.changed: a record that a criterion is met another way is no
  // word on a changed check, nor on a criterion already met. A record of a check covers no
  // change made after it was asked: a check that changes again needs a new record. A draft
  // record with `pending` in place of that time is one of this session, so it counts. The
  // record of a criterion already met is written before its step ends, so its time tells
  // nothing. A withdrawn record covers no change. A record that a member answered with its
  // second option, such as "Undo this change", covers only a change made before that answer: a
  // later one made it again. kinds are the kinds of the registry.
  const covers = (record, change, kinds) => {
    if (record.state === 'withdrawn') return false;
    if (!(isObject(record.decision) && record.decision.changed === change.kind)) return false;
    if (change.kind === 'check' && isObject(record.asked) &&
      Date.parse(record.asked.at) < change.at) return false;
    const own = (Array.isArray(record.follows) && record.follows.includes(change.id)) ||
      (isObject(record.about) && record.about.item === change.id);
    if (!own || record.state !== 'answered' || !isObject(record.answer)) return own;
    const kind = kinds.find((one) => isObject(record.decision) &&
      one.kind === record.decision.changed);
    if (record.answer.option !== lib.changeSecond(kind).title) return true;
    const answeredAt = Date.parse(record.answer.at);
    return Number.isFinite(answeredAt) && change.at <= answeredAt;
  };

  // missing returns the line of the checks for change, a change that no record covers: the
  // fix, and the cause, with the kind that the record needs.
  function missing({ id, kind }) {
    const lacks = `no record of a change of the kind ${kind} in the questions has it.`;
    if (kind === 'already_met') {
      return `Record that ${id} was already met in the questions.\nIts check passed on the ` +
        `start commit, and ${lacks}`;
    }
    return `Record the change of the check of ${id} in the questions.\nThe run changed ` +
      `that check since the lock that Verify ran, and ${lacks} An older record does not count.`;
  }

  // review returns a result for a session of review-fast-track that did not send the stage back
  // for a locked check that is wrong, and for a session of review-implementation that did not
  // send it back to its plan although the facts ask for it: a failed row of the last implement-plan
  // session with a line that go-back reads, acceptance checks lost in the store (lost of
  // lib/stored-locks.cjs, read within the time of io), or a line of screens in
  // .notes/screen-files.txt. A store that cannot be read is a result with its line and no point.
  // The session went back when it recorded changes-requested, with a go_back point or after
  // go-back wrote its points and qory refused them. A verdict that cannot be looked up counts
  // as none. The list of screens and the points of go-back count only with the mark of this
  // session (verbs/built.cjs, mine): a file of an earlier session of the run is stale.
  // A session of a review that recorded no verdict and did not run cannot-build after a part that
  // cannot be built is such a result too: the review would pass the change without that part.
  function review(io, home) {
    const { name } = goBack(home);
    if (!REVIEWS.includes(name)) return [];
    const stops = facts.stops(io, io.root);
    const stopped = Boolean(stops) &&
      (stops.criteria.size + stops.answers.size + stops.screens.length +
        stops.files.length + stops.limits.length + stops.lost.length + stops.wrong.size) > 0;
    let screens = [];
    const list = path.join(io.root, SCREEN_LIST);
    if (facts.mine(io, list)) {
      try {
        screens = facts.screenFile({ cwd: io.root }, list);
      } catch {
        screens = [list];
      }
    }
    let body = null;
    try {
      body = typeof io.verdict === 'function' ? io.verdict() : null;
    } catch {
      body = null;
    }
    if (!isObject(body) && facts.unstopped(io, io.root)) {
      return [{ line: 'Run checks.cjs cannot-build, as "The round" of your workflow lists.' +
        '\nA step of this run has a part that cannot be built, and this session did not stop ' +
        'for it.', point: 'A part that a person asked for can\'t be built.' }];
    }
    const sent = isObject(body) && body.verdict === 'changes-requested' &&
      ((Array.isArray(body.points) && body.points.some((point) => isObject(point) &&
        point.action === 'go_back')) || facts.mine(io, path.join(io.root, GO_BACK_POINTS)));
    if (sent) return [];
    const back = 'Run checks.cjs go-back --inputs <inputs>, as step 3 of ' +
      `workflow-${name} lists.\n`;
    if (name !== 'review-implementation') {
      return stopped ? [{ line: `${back}The last implement-fast-track session stopped on a wrong ` +
        'acceptance check, and this session recorded no go_back point.',
      point: 'The acceptance checks must be written again.' }] : [];
    }
    const point = 'The build needs a change to its plan.';
    if (stopped) {
      return [{ line: `${back}A step of the last implement-plan session stopped on a change ` +
        'that only the plan makes, and this session recorded no go_back point.', point }];
    }
    const lost = faulted(() => (locks.lost(io, 'end') ? [{ lost: true }] : []));
    if (lost.length) {
      return [lost[0].fault ? { line: lost[0].fault, point: null } : { line: `${back}The ` +
        'acceptance checks were lost in the store, and this session recorded no go_back point.',
      point }];
    }
    return screens.length ? [{
      line: 'Run checks.cjs go-back with --screens, as "The reviewers" of ' +
        `workflow-review-implementation lists.\n${SCREEN_LIST} has a screen file that needs a ` +
        'demo criterion, and this session recorded no go_back point.',
      point: 'A changed screen has no demo in the acceptance criteria.',
    }] : [];
  }

  // unrecorded returns the line of each change that no record in the questions of io.root has,
  // and of each stored version that relocked or claims cannot read, each line once. verb is
  // the command that a line about a pull names.
  function unrecorded(io, verb) {
    const read = [...relocked(io, verb), ...claims(io, verb)];
    const changes = read.filter((one) => !one.fault);
    const kinds = changes.length ? lib.changeKindsOf(io.plugin, OWN_KINDS) : [];
    const kept = changes.length ? records(io.root, kinds) : [];
    return [...new Set([
      ...changes.filter((change) => !kept.some((one) => covers(one, change, kinds)))
        .map(missing),
      ...read.filter((one) => one.fault).map((one) => one.fault)])];
  }

  // timedOf returns io with the time up to which its pulls can run, so that a pull can wait
  // out a restart of Qory Apiary or the gateway.
  const timedOf = (io) => ({ ...io, until: (io.now || Date.now)() + lib.QORY_READ_MS });

  // due returns the lines of unrecorded for `check questions` in a run, so that the session
  // records each change before the review and not at the end. Outside a run, and with an
  // inputs.json that cannot be read, which the end check reports, it returns none.
  function due(io) {
    try {
      if (lib.runId(io, 'check') === null) return [];
    } catch (error) {
      if (error instanceof lib.Missing) return [];
      throw error;
    }
    return unrecorded(timedOf(io), 'check');
  }

  // reviews reports whether the session of io is a review session, as reviewOf of lib/start.cjs
  // reads it. An inputs.json that cannot be read marks none.
  function reviews(io) {
    try {
      return starts.reviewOf(io, 'end') !== null;
    } catch (error) {
      if (error instanceof lib.Missing) return false;
      throw error;
    }
  }

  // end returns a result of the check at the end for each change that no record of a change
  // in the questions of root has, and, when the session has no points.json, for each blocked
  // criterion and answer: it ends with the questions and the points. A change is a check that
  // the run changed since the lock that Verify ran (relocked), or a criterion that the start
  // commit already meets, as the done row checks of the build ledger states (claims); each
  // criterion and kind has one result (unrecorded). A stored version that relocked or claims
  // cannot read is a result with its line and no point, so the session pulls and ends again. A
  // change with no record is work of the session alone (1220.3): its result has a line for the
  // session, which records the change and ends again, and no point, so no
  // points.json that end writes has it. At the third failed check, end escalates with the
  // points of the other results, and with no point at all the session ends with no verdict.
  // A review session gets no result of unrecorded: it has no checkout to compare the checks in
  // and may not write the questions.
  function end(io) {
    const home = homeOf(io.plugin);
    // All pulls of the stored locks, the verification and the build ledger share one time. A
    // pull with no time left is a line of the end check, as any version that cannot be read.
    const timed = timedOf(io);
    const missed = reviews(io) ? []
      : unrecorded(timed, 'end').map((line) => ({ line, point: null }));
    missed.push(...review(timed, home));
    if (fs.existsSync(io.points)) return missed;
    const result = (point) => ([item, { name, base }]) => ({
      line: `Add an answer point for ${item}.\n${name} has a Blocked: line for it, and the ` +
        'session has no points.json.',
      point: point.replace('<base>', () => base),
    });
    const back = goBack(home);
    const went = (point) => ([item, { name }]) => ({
      line: `Add a go_back point for ${item}.\n${name} has a Blocked: line for it, and the ` +
        'session has no points.json.',
      point,
    });
    return [
      ...missed,
      ...[...blocked(io.root, home, LINE, asking(home, LINE))].map(result('A criterion can\'t be ' +
        'met as approved, but the run ended before it asked you what to do. Start it again.')),
      ...[...blocked(io.root, home, CONTRADICTS, asking(home, CONTRADICTS))].map(result('A ' +
        'criterion contradicts a newer change on <base>, but the run ended before it asked you ' +
        'what to do. Start it again.')),
      ...[...blocked(io.root, home, ANSWER, asking(home, ANSWER))].map(result('The run stopped ' +
        'on an answer the build can\'t follow and didn\'t ask what to do.')),
      ...(back.records ? [
        ...[...blocked(io.root, home, LINE, back.roles)].map(went('The run stopped on a ' +
          'criterion that cannot be met as approved and asked for no change to the plan.')),
        ...[...blocked(io.root, home, ANSWER, back.roles)].map(went('The run stopped on an ' +
          'answer the build can\'t follow and asked for no change to the plan.')),
      ] : []),
    ];
  }

  return { blockedCriteria, due, end };
};

// The roles, for the test that lib/roles.cjs checks the name of each of their agents.
module.exports.ROLES = ROLES;
