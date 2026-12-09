// A criterion that the agent of the role planner, check-writer, developer or debugger cannot
// meet as approved: the report of the agent has the line "Blocked: needs a change to
// criterion <ac-N>: <the change>". Each such criterion needs one question with the three
// answers that lib/ac-question.cjs checks, and an `answer` point on it. A member's answer that
// such an agent cannot follow: the line "Blocked: needs a change to the answer of <question
// id>: <the change>". The run reopens that question, and it needs an `answer` point on it. The
// rule of points.json checks each point, and the check at the end finds a session that ends
// with such a line and no points.json. When the push of the questions failed, a `run_again`
// point that names it takes the place of the answer point: the writer's newest report lists the
// question, and a fresh pull of the questions shows that Qory Apiary does not have it.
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
// The report of the questions writer, and the items of its lists "Added:" and "Withdrawn or
// reopened:" (agents/questions-writer.md of core, "Expected output").
const WRITER = /^questions-writer-([0-9]{1,9})\.md$/;
const ITEM = /^- `?([a-z0-9-]{1,32})`?: (.*)$/;
// The text of the run_again point of a failed push, as running-a-software-workflow lists it
// ("A blocked criterion" step 3, "A blocked answer" step 4). The point quotes the criterion
// beside its id, as the rule of a point of core asks.
const askAbout = (item) => (text) =>
  text.startsWith(`The question about ${item.toUpperCase()}, "`) &&
  text.endsWith('", was not sent.');
const ASK_AGAIN = (text) => /^The question about ".+" was not sent again\.$/.test(text);
// The most milliseconds of the pull of the questions: the end hook counts it in its time
// (verbs/end.cjs of core).
const PULL_MS = 5000;

module.exports = (lib) => {
  const { isObject } = lib;
  const { agentOf, homeOf } = require('./roles.cjs')(lib);

  // blocked returns each criterion of a Blocked: line in the newest report of the agent of
  // each role of ROLES in root, as roles.json of home binds it, with the name of that report,
  // in the order of ROLES: a later start of the agent that meets the criterion ends its line.
  // With no home, the agents of the roles are not known, so the newest report of every agent
  // counts, in the order of the names: no bind can hide a line from the check. With form
  // ANSWER, it returns the question ids of the lines on an answer.
  function blocked(root, home, form = LINE) {
    const out = new Map();
    let names;
    try {
      names = fs.readdirSync(path.join(root, '.reports'));
    } catch {
      return out;
    }
    const wanted = home ? ROLES.map(([role, agent]) => agentOf(home, role, agent)) : null;
    const newest = new Map();
    for (const name of names) {
      const found = REPORT.exec(name);
      if (!found) continue;
      const number = Number(found[2]);
      if (!newest.has(found[1]) || newest.get(found[1]).number < number) {
        newest.set(found[1], { name, number });
      }
    }
    for (const agent of wanted || [...newest.keys()].sort()) {
      if (!newest.has(agent)) continue;
      const { name } = newest.get(agent);
      let text;
      try {
        text = fs.readFileSync(path.join(root, '.reports', name), 'utf8');
      } catch {
        continue;
      }
      const found = form.exec(text);
      if (found && !out.has(found[1])) out.set(found[1], name);
    }
    return out;
  }

  // answered reports whether question has a member's answer that the run can ask about again:
  // it is answered, or a reopen moved its answer to history.
  const answered = (question) => isObject(question) && (question.state === 'answered' ||
    (question.state === 'open' && Array.isArray(question.history) &&
      question.history.length > 0));

  // asks reports whether question asks about item with the three answers: rule, the rule of
  // lib/ac-question.cjs, finds nothing in it.
  const asks = (question, item, rule, context) => isObject(question) &&
    question.state === 'open' && isObject(question.about) &&
    question.about.type === 'acceptance-criteria' && question.about.item === item &&
    rule.check(question, question.id, { context }).length === 0;

  // writerLists returns the items of list, "Added:" or "Withdrawn or reopened:", in the newest
  // report of the questions writer in root: a Map of question id to the rest of its line.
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
  // answer point on its question, which the check of core finds open, when that question is
  // answered, or open with an answer in its history. A line on any other id needs none: the
  // run ends it as a failure. A run_again point that names a failed push takes the place of
  // the answer point only when the writer's newest report lists the question, and Qory Apiary
  // does not have it: for a criterion, no open question that asks about it; for an answer,
  // the question still answered. Otherwise the session skipped the question, or Qory Apiary
  // has it, and the answer point is still needed.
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
    const reopened = answers.size ? writerLists(context.root, 'Withdrawn or reopened:')
      : new Map();
    for (const [id, name] of answers) {
      if (!answered(questions.get(id)) || pointed((question) => question === id)) continue;
      const failed = again(ASK_AGAIN) && reopened.get(id) === 'reopened' && apiary() !== null &&
        apiary().some((question) => question.id === id && question.state === 'answered');
      if (!failed) run.find(missing(id, name));
    }
  }

  // end returns a result of the check at the end for each blocked criterion of root when the
  // session has no points.json: it ends with the questions and the points.
  function end(io) {
    if (fs.existsSync(path.join(io.root, 'points.json'))) return [];
    const home = homeOf(io.plugin);
    const result = (point) => ([item, name]) => ({
      line: `Add an answer point for ${item}.\n${name} has a Blocked: line for it, and the ` +
        'session has no points.json.',
      point,
    });
    return [
      ...[...blocked(io.root, home)].map(result('The run stopped on a criterion that cannot ' +
        'be met as approved and asked no question about it, and another round asks it.')),
      ...[...blocked(io.root, home, ANSWER)].map(result('The run didn\'t ask again about an ' +
        'answer the build can\'t follow.')),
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

  return { blocked, points, end, stop };
};

// The roles, for the test that lib/roles.cjs checks the name of each of their agents.
module.exports.ROLES = ROLES;
