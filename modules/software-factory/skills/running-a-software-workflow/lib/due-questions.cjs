// The questions that a line of a check asks the run for: criteria newer than the target ("Ask a
// question about the newer criteria, ..."). The line ends the run with the question and an
// `answer` point on it, as a Blocked: line of lib/blocked-criterion.cjs does. A check records
// the questions of its lines in .reports/questions/<session>/<key>.json of the artifact
// folder, where session is the number in QORY_SESSION, or 0 with none, as .reports/end.json
// keys its records, and key is the type that it checks; a later check of the same key in the
// same session replaces the record, and a record of another session binds no session. The rule
// of points.json checks the point of each, and the check at the end finds a session that ends
// with a record and no points.json. When the push of the questions failed, a `run_again` point
// with the text of the answer point, NEWER_POINT, takes its place, as lib/blocked-criterion.cjs
// takes it for a blocked criterion: the writer's newest report lists the question under "Added:", and a
// fresh pull of the questions shows that Qory Apiary does not have it.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The folder of the records, under the artifact folder.
const FOLDER = path.join('.reports', 'questions');
// The text of the answer point of the question about the newer criteria, as "Criteria newer
// than the approved ones" of running-a-software-workflow lists it. After a failed push of the
// question, the run_again point has the same text, as "Points" of running-a-workflow lists.
const NEWER_POINT = 'The acceptance criteria changed after their approval.';

// The titles of the two options of the question about criteria newer than the target
// (askAbove of lib/build.cjs): its about is the criteria with no item, so an answer of either
// is about each criterion.
const NEWER_OPTIONS = ['Use the newer criteria', 'Keep the approved criteria'];
// SESSION is the form of QORY_SESSION, as verbs/end.cjs of the core checks reads it.
const SESSION = /^[1-9][0-9]{0,5}$/;

// folderOf returns the folder of the records of the session of env under root.
function folderOf(root, env) {
  const number = (env || process.env).QORY_SESSION;
  return path.join(root, FOLDER, typeof number === 'string' && SESSION.test(number) ? number
    : '0');
}

// The factory takes the library of the core checks, for isObject and writeJson.
module.exports = (lib) => {
  const { isObject, writeJson } = lib;
  const { writerLists, stored } = require('./blocked-criterion.cjs')(lib);

  // record writes the questions of a check of key in context, as fromFindings returns them.
  // With none, it removes the record. It records only in a check of an artifact folder, as a
  // push and end --offline write nothing.
  function record(context, key, questions) {
    if (context.mode !== 'check' || context.offline || !context.root) return;
    const file = path.join(folderOf(context.root, context.env), `${key}.json`);
    if (!questions.length) {
      fs.rmSync(file, { force: true });
      return;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeJson(file, questions);
  }

  // fromFindings returns the questions that findings, the findings of a check, ask for: one
  // per finding whose first line starts with "Ask a question about the newer criteria". A
  // question about the criteria newer than version <M> of "changed after version <M>." has
  // { kind: 'newer', version: <M>, items }, with items the ids of its line "Changed:", or null
  // with no such line, as in a push: the question must name them, since the answer reads them.
  function fromFindings(findings) {
    return findings.flatMap((finding) => {
      const [first, ...rest] = String(finding).split('\n');
      const newer = /^Ask a question about the newer criteria, changed after version (\d+)\./
        .exec(first);
      if (newer) {
        const changed = rest.map((line) => /^ *Changed: (.*)\.$/.exec(line)).find(Boolean);
        const items = !changed ? null : changed[1] === 'none' ? []
          : changed[1].split(', ').filter((id) => /^ac-[1-9][0-9]*$/.test(id));
        return [{ kind: 'newer', version: Number(newer[1]), items }];
      }
      return [];
    });
  }

  // due returns the questions of each record of the session of env in root, each with the
  // name of its record. A question of another kind than newer, which no check records, asks
  // for nothing.
  function due(root, env) {
    const folder = folderOf(root, env);
    let names;
    try {
      names = fs.readdirSync(folder).filter((name) => name.endsWith('.json')).sort();
    } catch {
      return [];
    }
    return names.flatMap((name) => {
      let list;
      try {
        list = JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
      } catch {
        return [];
      }
      return (Array.isArray(list) ? list : [])
        .filter((question) => isObject(question) && question.kind === 'newer')
        .map((question) => ({ ...question, name }));
    });
  }

  // What a question of due is about, for a line.
  const WORDS = 'the newer criteria';

  // titled reports whether question has an option with each of titles.
  const titled = (question, titles) => Array.isArray(question.options) &&
    titles.every((title) => question.options.some((one) => isObject(one) && one.title === title));

  // asks reports whether question, an open question of the newest questions, asks what a
  // question of due asks for: the two options of the newer criteria, about the criteria with
  // no item.
  function asks(question) {
    if (!isObject(question) || question.state !== 'open' || !isObject(question.about)) {
      return false;
    }
    const { about } = question;
    return about.item === undefined && about.type === 'acceptance-criteria' &&
      titled(question, NEWER_OPTIONS);
  }

  // unnamed returns what the context of question, a question about the newer criteria, does
  // not name of one, its record: "after the approved version <M>.", and AC-N for each id of
  // items. The answer reads both (lib/build.cjs, newerCovers), so the context must name them.
  function unnamed(question, one) {
    const context = typeof question.context === 'string' ? question.context : '';
    const missing = [];
    if (Number.isInteger(one.version) &&
      !context.includes(`after the approved version ${one.version}.`)) {
      missing.push(`"after the approved version ${one.version}."`);
    }
    for (const id of Array.isArray(one.items) ? one.items : []) {
      const upper = String(id).toUpperCase();
      if (!new RegExp(`(^|[^A-Za-z0-9-])${upper}([^0-9]|$)`).test(context)) missing.push(upper);
    }
    return missing;
  }

  // points checks list, the points of points.json in a check of context: each recorded
  // question needs an answer point on an open question that asks it, or the run_again point
  // NEWER_POINT when the push of that question failed (unsent), and a question about the
  // newer criteria names what its record has.
  function points(run, list, context) {
    const found = due(context.root, context.env);
    if (!found.length) return;
    run.did('recorded questions');
    const questions = new Map(context.questions().filter(isObject)
      .map((question) => [question.id, question]));
    let failed;
    const notSent = () => (failed === undefined ? (failed = unsent(list, questions, context))
      : failed);
    for (const one of found) {
      const asked = list.filter((point) => isObject(point) && point.action === 'answer')
        .map((point) => questions.get(point.question))
        .filter(asks);
      if (!asked.length && notSent()) continue;
      if (!asked.length) {
        run.find(`Add an answer point for ${WORDS}.\nThe check of ${one.name.slice(0, -5)} ` +
          'asked for a question about it.');
      } else if (asked.every((question) => unnamed(question, one).length)) {
        const question = asked[0];
        run.find(`Name ${unnamed(question, one).join(' and ')} in the context of ` +
          `${question.id}.\nThe check of ${one.name.slice(0, -5)} asked about the criteria ` +
          'changed after that version, and the answer counts only for what the question names.');
      }
    }
  }

  // unsent reports whether list has the run_again point NEWER_POINT for a failed push: the newest
  // report of the questions writer lists under "Added:" a question of questions that asks
  // about the newer criteria, and a fresh pull shows that Qory Apiary has no such question.
  // Otherwise the session skipped the question, or Qory Apiary has it, and the answer point is
  // still needed.
  function unsent(list, questions, context) {
    if (!list.some((point) => isObject(point) && point.action === 'run_again' &&
      point.text === NEWER_POINT)) return false;
    const added = writerLists(context.root, 'Added:');
    if (![...added.keys()].some((id) => asks(questions.get(id)))) return false;
    const apiary = stored(context);
    return apiary !== null && !apiary.some(asks);
  }

  // end returns a result of the check at the end for each recorded question when the session
  // has no points.json: it ends with the questions and the points.
  function end(io) {
    if (fs.existsSync(path.join(io.root, 'points.json'))) return [];
    return due(io.root, io.env).map((one) => ({
      line: `Add an answer point for ${WORDS}.\nThe check of ${one.name.slice(0, -5)} asked ` +
        'for a question about it, and the session has no points.json.',
      point: 'The run stopped on a choice for a member and asked no question about it.',
    }));
  }

  return { record, fromFindings, points, end };
};
Object.assign(module.exports, { NEWER_OPTIONS, NEWER_POINT, SESSION });
