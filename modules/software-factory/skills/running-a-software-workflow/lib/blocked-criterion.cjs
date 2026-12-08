// A criterion that the agent of the role planner, check-writer, developer or debugger cannot
// meet as approved: the report of the agent has the line "Blocked: needs a change to
// criterion <ac-N>: <the change>". Each such criterion needs one question with the three
// answers that lib/ac-question.cjs checks, and an `answer` point on it. The rule of
// points.json checks that point, and the check at the end finds a session that ends with such
// a line and no points.json.
'use strict';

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

module.exports = (lib) => {
  const { isObject } = lib;
  const { agentOf, homeOf } = require('./roles.cjs')(lib);

  // blocked returns each criterion of a Blocked: line in the newest report of the agent of
  // each role of ROLES in root, as roles.json of home binds it, with the name of that report,
  // in the order of ROLES: a later start of the agent that meets the criterion ends its line.
  // With no home, the agents of the roles are not known, so the newest report of every agent
  // counts, in the order of the names: no bind can hide a line from the check.
  function blocked(root, home) {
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
      const found = LINE.exec(text);
      if (found && !out.has(found[1])) out.set(found[1], name);
    }
    return out;
  }

  // asks reports whether question asks about item with the three answers: rule, the rule of
  // lib/ac-question.cjs, finds nothing in it.
  const asks = (question, item, rule, context) => isObject(question) &&
    question.state === 'open' && isObject(question.about) &&
    question.about.type === 'acceptance-criteria' && question.about.item === item &&
    rule.check(question, question.id, { context }).length === 0;

  // points checks list, the points of points.json in a check of context: each blocked criterion
  // needs an answer point on an open question that asks about it.
  function points(run, list, context, rule) {
    const found = blocked(context.root, homeOf(context.plugin));
    if (!found.size) return;
    run.did('blocked criteria');
    const questions = new Map(context.questions().filter(isObject)
      .map((question) => [question.id, question]));
    for (const [item, name] of found) {
      const answered = list.some((point) => isObject(point) && point.action === 'answer' &&
        asks(questions.get(point.question), item, rule, context));
      if (!answered) {
        run.find(`Add an answer point for ${item}.\n${name} has a Blocked: line for it.`);
      }
    }
  }

  // end returns a result of the check at the end for each blocked criterion of root when the
  // session has no points.json: it ends with the questions and the points.
  function end(io) {
    if (fs.existsSync(path.join(io.root, 'points.json'))) return [];
    return [...blocked(io.root, homeOf(io.plugin))].map(([item, name]) => ({
      line: `Add an answer point for ${item}.\n${name} has a Blocked: line for it, and the ` +
        'session has no points.json.',
      point: 'The run stopped on a criterion that cannot be met as approved and asked no ' +
        'question about it, and another round asks it.',
    }));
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
