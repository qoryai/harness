// The questions that a line of a check or of lock asks the run for: a criterion whose locked
// check must change ("Ask a question about <ac-N>: ..."), criteria newer than the target ("Ask a
// question about the newer criteria, ..."), and a change of the lock ("Ask a question about the
// lock: ..."). The line ends the run with the question and an `answer` point on it, as a
// Blocked: line of lib/blocked-criterion.cjs does. A check records the questions of its lines
// in .reports/questions/<session>/<key>.json of the artifact folder, where session is the
// number in QORY_SESSION, or 0 with none, as .reports/end.json keys its records, and key is the
// type that it checks, or lock for the runs of lock; a later check of the same key in the same
// session replaces the record, and a record of another session binds no session. The rule of
// points.json checks the point of each, and the check at the end finds a session that ends
// with a record and no points.json.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The folder of the records, under the artifact folder.
const FOLDER = path.join('.reports', 'questions');
// The titles of the two options of the question about criteria newer than the target
// (askAbove of lib/build.cjs): its about is the criteria with no item, so an answer of either
// is about each criterion.
const NEWER_OPTIONS = ['Use the newer criteria', 'Keep the approved criteria'];
// The titles of the two options of the question about a change of the lock outside its checks
// (types/acceptance-lock.cjs, lockChange): lock the checks again with the change, or undo it.
const LOCK_OPTIONS = ['Lock again with the change', 'Undo the change'];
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
  // per finding whose first line starts with "Ask a question about". A question about the
  // criteria newer than version <M> of "changed after version <M>." has { kind: 'newer',
  // version: <M>, items }, with items the ids of its line "Changed:", or null with no such
  // line, as in a push: the question must name them, since the answer reads them.
  function fromFindings(findings) {
    return findings.flatMap((finding) => {
      const [first, ...rest] = String(finding).split('\n');
      const item = /^Ask a question about (ac-[1-9][0-9]*):/.exec(first);
      if (item) return [{ kind: 'criterion', item: item[1] }];
      const newer = /^Ask a question about the newer criteria, changed after version (\d+)\./
        .exec(first);
      if (newer) {
        const changed = rest.map((line) => /^ *Changed: (.*)\.$/.exec(line)).find(Boolean);
        const items = !changed ? null : changed[1] === 'none' ? []
          : changed[1].split(', ').filter((id) => /^ac-[1-9][0-9]*$/.test(id));
        return [{ kind: 'newer', version: Number(newer[1]), items }];
      }
      if (first.startsWith('Ask a question about the lock:')) return [{ kind: 'lock' }];
      return [];
    });
  }

  // due returns the questions of each record of the session of env in root, each with the
  // name of its record.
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
      return (Array.isArray(list) ? list : []).filter(isObject)
        .map((question) => ({ ...question, name }));
    });
  }

  // words returns what a question of due is about, for a line.
  const words = (question) => (question.kind === 'criterion' ? question.item
    : question.kind === 'newer' ? 'the newer criteria' : 'the lock');

  // titled reports whether question has an option with each of titles.
  const titled = (question, titles) => Array.isArray(question.options) &&
    titles.every((title) => question.options.some((one) => isObject(one) && one.title === title));

  // asks reports whether question, an open question of the newest questions, asks what one,
  // a question of due, asks for: the three answers about its criterion, which rule, the rule
  // of lib/ac-question.cjs, passes, or the two options of the newer criteria or of the lock.
  function asks(question, one, rule, context) {
    if (!isObject(question) || question.state !== 'open' || !isObject(question.about)) {
      return false;
    }
    const { about } = question;
    if (one.kind === 'criterion') {
      return about.type === 'acceptance-criteria' && about.item === one.item &&
        rule.check(question, question.id, { context }).length === 0;
    }
    if (about.item !== undefined) return false;
    return one.kind === 'newer'
      ? about.type === 'acceptance-criteria' && titled(question, NEWER_OPTIONS)
      : about.type === 'acceptance-lock' && titled(question, LOCK_OPTIONS);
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
  // question needs an answer point on an open question that asks it, and a question about the
  // newer criteria names what its record has.
  function points(run, list, context, rule) {
    const found = due(context.root, context.env);
    if (!found.length) return;
    run.did('recorded questions');
    const questions = new Map(context.questions().filter(isObject)
      .map((question) => [question.id, question]));
    for (const one of found) {
      const asked = list.filter((point) => isObject(point) && point.action === 'answer')
        .map((point) => questions.get(point.question))
        .filter((question) => asks(question, one, rule, context));
      if (!asked.length) {
        run.find(`Add an answer point for ${words(one)}.\nThe check of ${one.name.slice(0, -5)} ` +
          'asked for a question about it.');
      } else if (one.kind === 'newer' && asked.every((question) => unnamed(question, one).length)) {
        const question = asked[0];
        run.find(`Name ${unnamed(question, one).join(' and ')} in the context of ` +
          `${question.id}.\nThe check of ${one.name.slice(0, -5)} asked about the criteria ` +
          'changed after that version, and the answer counts only for what the question names.');
      }
    }
  }

  // end returns a result of the check at the end for each recorded question when the session
  // has no points.json: it ends with the questions and the points.
  function end(io) {
    if (fs.existsSync(path.join(io.root, 'points.json'))) return [];
    return due(io.root, io.env).map((one) => ({
      line: `Add an answer point for ${words(one)}.\nThe check of ${one.name.slice(0, -5)} asked ` +
        'for a question about it, and the session has no points.json.',
      point: 'The run stopped on a choice for a member and asked no question about it.',
    }));
  }

  return { record, fromFindings, points, end };
};
Object.assign(module.exports, { NEWER_OPTIONS, LOCK_OPTIONS });
