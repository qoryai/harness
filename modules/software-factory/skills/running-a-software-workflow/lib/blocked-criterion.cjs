// A criterion that the agent of the role planner, check-writer, developer or debugger cannot
// meet as approved: the report of the agent has the line "Blocked: needs a change to
// criterion <ac-N>: <the change>". Each such criterion needs one question with the three
// answers that lib/ac-question.cjs checks, and an `answer` point on it. A member's answer that
// such an agent cannot follow, nor meet another way: the line "Blocked: needs a change to the
// answer of <question id>: <what blocks it>". The run asks one new question whose follows
// lists that question, and it needs an `answer` point on it. The rule of points.json checks
// each point, and the check at the end finds a session that ends with such a line and no
// points.json. When the push of the questions failed, a `run_again` point takes the place of
// the answer point: the writer's newest report lists the question, and a fresh pull of the
// questions shows that Qory Apiary does not have it. A change that such an agent made, to meet
// a criterion or an answer another way, is an item of its list "Changed:", and the check at
// the end finds each one that no record of a change in the questions has
// (running-a-software-workflow, "A change an agent made"). It finds the same way a check of an
// unchanged criterion that the newest lock of a run changed since the newest lock that has an
// approval, which it reads from the lock versions of the artifact folder (relocked), and a
// criterion whose check passed on the start commit, which the done row checks of the build
// ledger has (claims). Neither rests on a report or on a file that the session writes.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// The roles of Build whose agent's line ends the run with the question, each with the agent
// of software-factory that fills it, and each report as .reports/<agent>-<n>.md of the
// artifact folder: the planner and the check writer of plan-the-build and
// write-acceptance-checks, and the developer and the debugger of implement-changes.
const ROLES = [['planner', 'build-planner'], ['check-writer', 'acceptance-check-writer'],
  ['developer', 'software-developer'], ['debugger', 'software-debugger']];
const REPORT = /^([a-z0-9][a-z0-9-]*)-([0-9]{1,9})\.md$/;
const LINE = /^Blocked: needs a change to criterion `?(ac-[1-9][0-9]*)`?(?![\w`-])/m;
// The line of an answer, with the question id of the points of core (types/points.cjs).
const ANSWER = /^Blocked: needs a change to the answer of `?([a-z0-9-]{1,32})`?: \S/m;
// The report of the questions writer, and the items of its list "Added:"
// (agents/questions-writer.md of core, "Expected output"), with the ids of follows at the end.
const WRITER = /^questions-writer-([0-9]{1,9})\.md$/;
const ITEM = /^- `?([a-z0-9-]{1,32})`?: (.*)$/;
const FOLLOWS = /; follows: ([a-z0-9, -]+)$/;
// An item of the list "Changed:" of an agent's report, with the id of a criterion or of a
// question (running-a-software-workflow, "A change an agent made"). What changed and why may
// go on in the lines below it, so the id alone counts.
const CHANGE = /^- `?([a-z0-9-]{1,32})`?:/i;
// The role whose agent writes the checks, and the kind of the record of a criterion that it
// lists under "Changed:"; the agent of any other role changes how the criterion is met.
const CHECK_ROLE = 'check-writer';
const kindsOfRoles = (roles) => [...new Set(roles.map((role) => (role === CHECK_ROLE ? 'check'
  : 'criterion')))].sort();
// A criterion id, the item of a record of a change of a criterion.
const CRITERION = /^ac-[1-9][0-9]*$/;
// The kinds of a record of a change of this module, for an end check with no registry.
const OWN_KINDS = require('../change-kinds.json');
// The text of the run_again point of a failed push: the text of its answer point, as
// "Points" of running-a-workflow lists, for a blocked criterion ("A blocked criterion" step
// 3), which quotes the criterion beside its id, and for a blocked answer ("A blocked answer"
// step 4).
const askAbout = (item) => (text) => text.startsWith(`${item.toUpperCase()}, "`) &&
  text.includes('", cannot be met as approved: ');
const BLOCKED_ANSWER = (text) => text.startsWith('The build cannot follow the answer "');
// The most milliseconds of the pull of the questions: the end hook counts it in its time
// (verbs/end.cjs of core).
const PULL_MS = 5000;

module.exports = (lib) => {
  const { isObject } = lib;
  const { agentOf, homeOf } = require('./roles.cjs')(lib);
  const { rewritten, lockNumbers, readLock } = require('./kept-checks.cjs');

  // blocked returns each criterion of a Blocked: line in the newest report of the agent of
  // each role, as newestReports reads them, with the name of that report: a later start of the
  // agent that meets the criterion ends its line. With form ANSWER, it returns the question
  // ids of the lines on an answer.
  function blocked(root, home, form = LINE) {
    const out = new Map();
    for (const { name, text } of newestReports(root, home)) {
      const found = form.exec(text);
      if (found && !out.has(found[1])) out.set(found[1], name);
    }
    return out;
  }

  // newestReports returns { name, text, at, roles } of the newest report of the agent of each
  // role of ROLES in root, as roles.json of home binds it, in the order of ROLES, with at the
  // time of its file and roles each role of its agent, once for an agent of two roles. With
  // all, it returns every report of
  // those agents. With no home, the agents of the roles are not known, so the reports of every
  // agent count, in the order of the names, each with the role that its agent fills in
  // software-factory, or none: no bind can hide a line from the check.
  function newestReports(root, home, all = false) {
    const out = [];
    let names;
    try {
      names = fs.readdirSync(path.join(root, '.reports'));
    } catch {
      return out;
    }
    const wanted = home ? ROLES.map(([role, agent]) => agentOf(home, role, agent)) : null;
    // With no home, an agent has the role that it fills in software-factory, as agentOf
    // falls back to it, and any other agent has none.
    // An agent that roles.json binds to two roles has both.
    const rolesOf = (agent) => (wanted ? ROLES.filter((one, at) => wanted[at] === agent)
      : ROLES.filter(([, own]) => own === agent)).map(([role]) => role);
    const byAgent = new Map();
    for (const name of names) {
      const found = REPORT.exec(name);
      if (!found) continue;
      if (!byAgent.has(found[1])) byAgent.set(found[1], []);
      byAgent.get(found[1]).push({ name, number: Number(found[2]) });
    }
    for (const agent of wanted ? [...new Set(wanted)] : [...byAgent.keys()].sort()) {
      if (!byAgent.has(agent)) continue;
      const reports = byAgent.get(agent).sort((a, b) => a.number - b.number);
      for (const { name } of all ? reports : reports.slice(-1)) {
        try {
          const file = path.join(root, '.reports', name);
          out.push({ name, text: fs.readFileSync(file, 'utf8'), at: fs.statSync(file).mtimeMs,
            roles: rolesOf(agent) });
        } catch {
          continue;
        }
      }
    }
    return out;
  }

  // changes returns each item of the list "Changed:" in every report of the agent of each
  // role, as newestReports reads them: { id, name, at, kind }, with the id in lower case, name
  // the report and at the time of its file. A later start that changed nothing does not end
  // the change of an earlier one. kinds are the kinds of the record of a criterion, by the
  // roles of the agent: check for the check writer, else criterion, and none for an answer or
  // for an agent of no role. A record of one of them covers the change. kind is the first.
  function changes(root, home) {
    const out = [];
    for (const { name, text, at: time, roles } of newestReports(root, home, true)) {
      const lines = text.replace(/\r\n?/g, '\n').split('\n');
      let at = lines.findIndex((line) => line.trim() === 'Changed:');
      while (at >= 0 && ++at < lines.length && lines[at].trim()) {
        const item = CHANGE.exec(lines[at]);
        const id = item ? item[1].toLowerCase() : null;
        if (id && id !== 'none') {
          const kinds = CRITERION.test(id) ? kindsOfRoles(roles) : [];
          out.push({ id, name, at: time, kind: kinds[0], kinds });
        }
      }
    }
    return out;
  }

  // relocked returns { id, at, kind } for each criterion that did not change and whose check
  // the newest lock of root differs from that of the newest lock with an approval: a change
  // of the kind check. The locks are the versions in the artifact folder (lockNumbers), and
  // index.json there, which a pull writes, lists each pulled version with its writer, its
  // time and its approvals. A lock gets an approval when its stage passed its gate, or when a
  // member accepted the escalation that ended it, so a lock with one is a lock that a person
  // approved or that a gate has shown. A lock of an earlier round of the same unfinished work
  // has none, and a fix of it is the run's own redo, with no record. The newest lock is the
  // run's: a version that the index does not list, which a push of this session stored, or
  // one that a run wrote. at is its time in the index, or now for a version of this session.
  // With no approved lock, or with the newest lock approved, no change is due.
  function relocked(root) {
    const newest = lockNumbers(root).at(-1);
    if (newest === undefined) return [];
    let versions = [];
    try {
      const index = JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8'));
      versions = index.artifacts.find((one) => isObject(one) &&
        one.type === 'acceptance-lock' && one.name === 'main').versions.filter(isObject);
    } catch {
      // No index, or none that lists a lock: no lock has an approval.
    }
    const approved = versions.filter((one) => one.cancelled !== true &&
      one.withdrawn !== true && Array.isArray(one.approvals) && one.approvals.length > 0 &&
      Number.isInteger(one.number)).map((one) => one.number).sort((a, b) => a - b).at(-1);
    if (approved === undefined || approved >= newest) return [];
    const listed = versions.find((one) => one.number === newest);
    if (listed && !(isObject(listed.writer) && listed.writer.kind === 'run')) return [];
    const [old, now] = [readLock(root, approved), readLock(root, newest)];
    if (!old || !now) return [];
    const at = listed ? Date.parse(listed.at) : Date.now();
    return rewritten(old.checks, now.checks).map((id) => ({ id: String(id).toLowerCase(), at,
      kind: 'check' }));
  }

  // ledgerRows returns the rows of the build ledger of root: those of
  // .reports/build-ledger.json, which resume and each step call of the session write, else of
  // the newest version in the folder build-ledger/main, else none.
  function ledgerRows(root) {
    const rows = (file) => {
      try {
        const { steps } = JSON.parse(fs.readFileSync(file, 'utf8'));
        return Array.isArray(steps) ? steps.filter(isObject) : null;
      } catch {
        return null;
      }
    };
    const own = rows(path.join(root, '.reports', 'build-ledger.json'));
    if (own) return own;
    const folder = path.join(root, 'build-ledger', 'main');
    let newest;
    try {
      newest = fs.readdirSync(folder).map((name) => /^v([1-9][0-9]{0,8})$/.exec(name))
        .filter(Boolean).map((found) => Number(found[1])).sort((a, b) => a - b).at(-1);
    } catch {
      return [];
    }
    return (newest && rows(path.join(folder, `v${newest}`, 'build-ledger.json'))) || [];
  }

  // claims returns { id, at, kind } for each criterion that the start commit already meets: a
  // change of the kind already_met. The fact is the member already_met of the newest done row
  // checks of the build ledger (ledgerRows): step end checks done writes there each criterion
  // whose locked checks passed in run locked on the start commit (lib/ledger.cjs,
  // startResults), after the clean check review that the step needs. at is the end of that
  // row. No report counts: the writer's line about such a check is for the check reviewer.
  // The row stays the newest done one in a later session and in the next round, so the
  // record stays due until it exists.
  function claims(root) {
    const row = ledgerRows(root).findLast((one) => one.id === 'checks' && one.state === 'done');
    if (!row || !Array.isArray(row.already_met)) return [];
    const at = Date.parse(row.ended_at);
    return row.already_met.filter((id) => typeof id === 'string')
      .map((id) => ({ id: id.toLowerCase(), at, kind: 'already_met' }));
  }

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

  // covers reports whether record is the record of change, an item of changes: a record that
  // follows the question id, or whose about.item is the criterion id. When the change has a
  // kind, the record has that kind in decision.changed, or one of its kinds when its agent
  // fills two roles: a record that a criterion is met
  // another way is no word on a changed check, nor on a criterion already met. A withdrawn
  // record covers no change. A record that a member answered with its second option, such as
  // "Undo this change", covers only a change of a report written before that answer: a later
  // report that lists the change again made it again. kinds are the kinds of the registry.
  const covers = (record, change, kinds) => {
    if (record.state === 'withdrawn') return false;
    const wanted = change.kinds || (change.kind ? [change.kind] : []);
    if (wanted.length && !(isObject(record.decision) &&
      wanted.includes(record.decision.changed))) return false;
    const own = (Array.isArray(record.follows) && record.follows.includes(change.id)) ||
      (isObject(record.about) && record.about.item === change.id);
    if (!own || record.state !== 'answered' || !isObject(record.answer)) return own;
    const kind = kinds.find((one) => isObject(record.decision) &&
      one.kind === record.decision.changed);
    if (record.answer.option !== lib.changeSecond(kind).title) return true;
    const answeredAt = Date.parse(record.answer.at);
    return Number.isFinite(answeredAt) && change.at <= answeredAt;
  };

  // answered reports whether question has a member's answer that a new question can follow:
  // it is answered, or an earlier reopen moved its answer to history.
  const answered = (question) => isObject(question) && (question.state === 'answered' ||
    (question.state === 'open' && Array.isArray(question.history) &&
      question.history.length > 0));

  // follows reports whether question is open and lists id in its follows.
  const follows = (question, id) => isObject(question) && question.state === 'open' &&
    Array.isArray(question.follows) && question.follows.includes(id);

  // followed returns the ids of follows at the end of rest, an item of the list "Added:".
  const followed = (rest) => {
    const found = FOLLOWS.exec(rest);
    return found ? found[1].split(/,\s*/).map((one) => one.trim()) : [];
  };

  // asks reports whether question asks about item with the three answers: rule, the rule of
  // lib/ac-question.cjs, finds nothing in it.
  const asks = (question, item, rule, context) => isObject(question) &&
    question.state === 'open' && isObject(question.about) &&
    question.about.type === 'acceptance-criteria' && question.about.item === item &&
    rule.check(question, question.id, { context }).length === 0;

  // writerLists returns the items of list, such as "Added:", in the newest report of the
  // questions writer in root: a Map of question id to the rest of its line.
  function writerLists(root, list) {
    const out = new Map();
    let newest = null;
    try {
      for (const name of fs.readdirSync(path.join(root, '.reports'))) {
        const found = WRITER.exec(name);
        if (found && (!newest || newest.number < Number(found[1]))) {
          newest = { name, number: Number(found[1]) };
        }
      }
      if (!newest) return out;
      const lines = fs.readFileSync(path.join(root, '.reports', newest.name), 'utf8')
        .replace(/\r\n?/g, '\n').split('\n');
      let at = lines.indexOf(list);
      while (at >= 0 && ++at < lines.length && lines[at].trim()) {
        const item = ITEM.exec(lines[at].trim());
        if (item) out.set(item[1], item[2].trim());
      }
    } catch {
      return out;
    }
    return out;
  }

  // stored returns the questions that Qory Apiary has, by a fresh `qory artifact pull
  // questions`, never by a cache that a process of an agent can write; [] when it has none.
  // It returns null outside the wall of a run, where no Qory Apiary answers, and when the pull
  // fails, takes more than PULL_MS, or its folder cannot be read.
  function stored(context) {
    if (context.offline || !(context.walled || lib.walled)()) return null;
    const ran = (context.spawn || childProcess.spawnSync)(lib.qoryPath(),
      ['artifact', 'pull', 'questions'], { env: context.env || process.env, encoding: 'utf8',
        timeout: PULL_MS });
    if (!ran || ran.error || ran.status !== 0) return null;
    const dir = (ran.stdout || '').trim().split('\n').at(-1).trim();
    if (!path.isAbsolute(dir)) return null;
    try {
      const newest = new lib.Context(dir, 'check', null).newest('questions', 'questions.json');
      if (!newest) return [];
      const data = JSON.parse(newest.text);
      return isObject(data) && Array.isArray(data.questions) ? data.questions.filter(isObject)
        : null;
    } catch {
      return null;
    }
  }

  // points checks list, the points of points.json in a check of context: each blocked criterion
  // needs an answer point on an open question that asks about it, and each blocked answer an
  // answer point on an open question that follows its question, when that question is
  // answered, or open with an answer in its history. A line on any other id needs none: the
  // run ends it as a failure. A run_again point of a failed push takes the place of the answer
  // point only when the writer's newest report lists the question under "Added:", and Qory
  // Apiary does not have it: for a criterion, no open question that asks about it; for an
  // answer, no question with the id of one that the writer added and that follows it.
  // Otherwise the session skipped the question, or Qory Apiary has it, and the answer point is
  // still needed.
  function points(run, list, context, rule) {
    const home = homeOf(context.plugin);
    const found = blocked(context.root, home);
    const answers = blocked(context.root, home, ANSWER);
    if (!found.size && !answers.size) return;
    const questions = new Map(context.questions().filter(isObject)
      .map((question) => [question.id, question]));
    const pointed = (test) => list.some((point) => isObject(point) && point.action === 'answer' &&
      test(point.question));
    const again = (test) => list.some((point) => isObject(point) &&
      point.action === 'run_again' && typeof point.text === 'string' && test(point.text));
    let fresh;
    const apiary = () => (fresh === undefined ? (fresh = stored(context)) : fresh);
    const missing = (id, name) => `Add an answer point for ${id}.\n${name} has a Blocked: ` +
      'line for it.';
    if (found.size) run.did('blocked criteria');
    const added = found.size ? writerLists(context.root, 'Added:') : new Map();
    for (const [item, name] of found) {
      if (pointed((id) => asks(questions.get(id), item, rule, context))) continue;
      const failed = again(askAbout(item)) &&
        [...added.keys()].some((id) => asks(questions.get(id), item, rule, context)) &&
        apiary() !== null && !apiary().some((question) => asks(question, item, rule, context));
      if (!failed) run.find(missing(item, name));
    }
    if (answers.size) run.did('blocked answers');
    const listed = answers.size && !added.size ? writerLists(context.root, 'Added:') : added;
    for (const [id, name] of answers) {
      if (!answered(questions.get(id)) ||
        pointed((question) => follows(questions.get(question), id))) continue;
      const asked = [...listed].filter(([, rest]) => followed(rest).includes(id))
        .map(([added]) => added);
      const failed = again(BLOCKED_ANSWER) && asked.length > 0 && apiary() !== null &&
        !apiary().some((question) => asked.includes(question.id));
      if (!failed) {
        run.find(`Add an answer point for a new question that follows ${id}.\n${name} has ` +
          'a Blocked: line for it.');
      }
    }
  }

  // missing returns the line of the end check for change, a change that no record covers: the
  // fix, and what lists the change. A change with a kind names the kind that the record needs.
  function missing({ id, name, kind, kinds = kind ? [kind] : [] }) {
    const lacks = `no record of a change ${kinds.length ? `of the kind ${kinds.join(' or ')} `
      : ''}in the questions has it.`;
    if (kind === 'already_met') {
      return `Record that ${id} was already met in the questions.\nIts check passed on the ` +
        `start commit, and ${lacks}`;
    }
    if (!name) {
      return `Record the change of the check of ${id} in the questions.\nThe run changed ` +
        `that check since the newest approved lock, and ${lacks}`;
    }
    return `Record the change of ${id} in the questions.\n${name} lists it under Changed:, ` +
      `and ${lacks}`;
  }

  // end returns a result of the check at the end for each change that no record of a change
  // in the questions of root has, and, when the session has no points.json, for each blocked
  // criterion and answer: it ends with the questions and the points. A change is an item of a
  // list "Changed:" (changes), a check that the run changed since the newest approved lock
  // (relocked), or a criterion that the start commit already meets, as the done row checks
  // of the build ledger states (claims); each criterion and kind has one
  // result. A change with no record is work of the session alone (1220.3): its result has a
  // line for the session, which records the change and ends again, and no point, so no
  // points.json that end writes has it. At the third failed check, end escalates with the
  // points of the other results, and with no point at all the session ends with no verdict.
  // shortcut: a record of an earlier change of the same criterion or answer counts too, since
  // a record has no round, unless a member undid it after the report; replace it when a check
  // can tell the session of a record.
  function end(io) {
    const home = homeOf(io.plugin);
    const unrecorded = [...changes(io.root, home), ...relocked(io.root),
      ...claims(io.root)];
    const kinds = unrecorded.length ? lib.changeKindsOf(io.plugin, OWN_KINDS) : [];
    const kept = unrecorded.length ? records(io.root, kinds) : [];
    const seen = new Set();
    const missed = unrecorded
      .filter((change) => !kept.some((one) => covers(one, change, kinds)))
      .filter((change) => !seen.has(`${change.id} ${change.kind}`) &&
        seen.add(`${change.id} ${change.kind}`))
      .map((change) => ({ line: missing(change), point: null }));
    if (fs.existsSync(path.join(io.root, 'points.json'))) return missed;
    const result = (point) => ([item, name]) => ({
      line: `Add an answer point for ${item}.\n${name} has a Blocked: line for it, and the ` +
        'session has no points.json.',
      point,
    });
    return [
      ...missed,
      ...[...blocked(io.root, home)].map(result('The run stopped on a criterion that cannot ' +
        'be met as approved and asked no question about it.')),
      ...[...blocked(io.root, home, ANSWER)].map(result('The run stopped on an answer the ' +
        'build can\'t follow and didn\'t ask what to do.')),
    ];
  }

  // stop returns the stop of the Blocked: lines that form matches, with the finding of such a
  // line in a step of the fast track, the newest row of the build ledger of root: small-change,
  // or a step fix:p<N> of a point of feedback after a newer row small-change than any row
  // plan. The fast track has no acceptance criteria, so no question on one can end its run.
  // The developer reports the line of a note that asks for more than the Fast track.
  function stop(form) {
    return {
      test: (reason) => form.test(reason),
      finding(reason, root) {
        let rows;
        try {
          rows = JSON.parse(fs.readFileSync(path.join(root, '.reports', 'build-ledger.json'),
            'utf8')).steps;
        } catch {
          return null;
        }
        const row = Array.isArray(rows) ? rows.at(-1) : null;
        if (!isObject(row) || !FAST_STEP.test(row.id)) return null;
        const last = (id) => rows.findLastIndex((one) => isObject(one) && one.id === id);
        if (last('small-change') < 0 || last('small-change') < last('plan')) return null;
        const item = LINE.exec(`Blocked: ${reason}`);
        return 'Report "Blocked: the note asks for more than the Fast track: <what it asks ' +
          `for>".\nThe step ${row.id} has no acceptance criteria, so no question on ` +
          `${item ? item[1] : 'a criterion'} can end the run.`;
      },
    };
  }

  // The steps of make-a-small-change on the fast track: the change of the proposal, and the
  // fix of a point of feedback.
  const FAST_STEP = /^(?:small-change|fix:p[1-9][0-9]*)$/;

  return { blocked, points, end, stop, writerLists, stored };
};

// The roles, for the test that lib/roles.cjs checks the name of each of their agents.
module.exports.ROLES = ROLES;
