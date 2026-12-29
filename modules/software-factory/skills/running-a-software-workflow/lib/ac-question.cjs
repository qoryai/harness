// The rule for the question about a criterion that Build cannot meet as approved, which the
// questions check runs for each question whose about is an acceptance-criteria output.
// The question has three options, written by the agent, one of each: "Change AC-N" with the
// proposed wording in `proposal`, "Make it met another way" and "Withdraw AC-N". Apiary adds
// the fourth, an answer of the person's, so the question has no option for it. N is the number
// of `about.item`. Its `context` is two Markdown paragraphs, `**Why:**` and `**Checked:**`.
// For a criterion that a newer change on the base branch contradicts, "Keep AC-N and change
// <base> back" stands in place of "Make it met another way".
// A criterion that no wording and no other way can meet has the question "Withdraw AC-N?"
// in its place, with two of those options and no "Change AC-N": "Withdraw AC-N" first, then
// "Make it met another way" (running-a-software-workflow, "A blocked criterion").
// The rule reads a new question in a check when the newest report of the agent of planner,
// check-writer, developer or debugger, as roles.json binds it, has a Blocked: line for the
// criterion of its about, as lib/blocked-criterion.cjs reads them; a report of another agent
// does not count, unless the check finds no harness home: then a report of any agent counts,
// since the agents of the roles are not known. It reads any question
// with an option titled like one of these answers, so that a push is read too.
// shortcut: a push reads no report, so a question about a blocked criterion with none of
// these titles passes a push; replace with the workflow when qory writes it into the run.
'use strict';

const ITEM = /^ac-([1-9][0-9]*)$/;
const TITLE = /^(Change|Withdraw) AC-([1-9][0-9]*)(?![0-9])/;
const ANOTHER = 'Make it met another way';
// The title of the option that keeps the criterion and undoes the change on the base branch.
const KEEP = /^Keep AC-([1-9][0-9]*) and change ([^\s:]+) back$/;
const LABELS = { Change: 'Change AC-N', Another: ANOTHER,
  Keep: 'Keep AC-N and change <base> back', Withdraw: 'Withdraw AC-N' };

// paragraph returns whether text has a paragraph that starts with label.
const paragraph = (text, label) => (typeof text === 'string' ? text : '')
  .split(/\n[ \t]*\n/).some((part) => part.trimStart().startsWith(label));

// contextFinds returns the findings of the context of question, named who: a paragraph that
// starts with **Why:**, with why in it, and one that starts with **Checked:**. The rule of
// lib/screen-question.cjs reads its context so too.
function contextFinds(question, who, why) {
  const finds = [];
  for (const [label, what] of [['**Why:**', why], ['**Checked:**', 'what you checked']]) {
    if (!paragraph(question.context, label)) {
      finds.push(`Add a paragraph that starts with ${label} to the context of ${who}.\n` +
        `Write ${what} in it. The context has no such paragraph.`);
    }
  }
  return finds;
}

module.exports = (lib) => {
  const { blockedCriteria, isObject, short } = lib;
  const { homeOf } = require('./roles.cjs')(lib);

  // valueOf shows a value that is no id: a string quoted, else its kind.
  function valueOf(value) {
    if (typeof value === 'string') return short(value, 40);
    if (value === undefined) return 'missing';
    return `a ${Array.isArray(value) ? 'list' : value === null ? 'null' : typeof value}`;
  }

  // kindOf returns the kind of the title of an answer, and its number, or null.
  function kindOf(title) {
    if (typeof title !== 'string') return null;
    if (title === ANOTHER) return { kind: 'Another' };
    const keep = KEEP.exec(title);
    if (keep) return { kind: 'Keep', number: Number(keep[1]), base: keep[2] };
    const found = TITLE.exec(title);
    return found ? { kind: found[1], number: Number(found[2]) } : null;
  }

  // lineOf returns { name, base } of the Blocked: line for the criterion of the about of
  // question, as lib/blocked-criterion.cjs returns it, with base only for a line on a change of
  // the base branch, for a new question in a check of a folder. It returns null with no such
  // line, for a question of an earlier version, and in a push, which reads no report.
  function lineOf(question, info) {
    const { context, earlier } = info || {};
    if (!context || context.mode !== 'check' || earlier) return null;
    const item = isObject(question.about) ? question.about.item : undefined;
    if (typeof item !== 'string') return null;
    const home = homeOf(context.plugin);
    return blockedCriteria(context.root, home).get(item) || null;
  }

  // applies returns whether question is a question about a criterion that cannot be met: a
  // title of an answer, or a new question in a check of a folder that has a Blocked: line for
  // the criterion of its about, as lineOf reads it.
  const applies = (options, line) => options.some((option) => kindOf(option.title)) ||
    line !== null;

  function check(question, who, info) {
    const finds = [];
    const options = (Array.isArray(question.options) ? question.options : []).filter(isObject);
    const line = lineOf(question, info);
    if (!applies(options, line)) return finds;
    // The line decides the second answer, and with no line, the title of an option.
    const contradicts = line ? line.base !== undefined
      : options.some((option) => KEEP.test(option.title));
    const second = contradicts ? 'Keep' : 'Another';
    const kinds = { Change: [], [second]: [], Withdraw: [] };
    options.forEach((option, place) => {
      const got = kindOf(option.title);
      if (got && kinds[got.kind]) kinds[got.kind].push({ option, place, ...got });
    });
    // The question "Withdraw AC-N?" has two options and no change to propose.
    const withdraws = !contradicts && typeof question.question === 'string' &&
      /^Withdraw AC-[1-9][0-9]*(?![0-9])/.test(question.question);
    const count = Array.isArray(question.options) ? question.options.length : 0;
    if (withdraws) {
      if (count !== 2 || kinds.Change.length || kinds.Withdraw.length !== 1 ||
        kinds.Withdraw[0].place !== 0) {
        finds.push(`Give ${who} 2 options: Withdraw AC-N, then Make it met another way.\n` +
          `${who} asks whether to withdraw the criterion, and has ${count}.`);
      }
      delete kinds.Change;
    } else if (count !== 3) {
      finds.push(`Give ${who} 3 options: Change AC-N, ${contradicts ? 'Keep AC-N' : ANOTHER} ` +
        `and Withdraw AC-N.\n${who} has ${count}.`);
    }
    for (const [kind, found] of Object.entries(kinds)) {
      if (found.length !== 1) {
        finds.push(`Give ${who} 1 option with the title "${LABELS[kind]}".\n${who} has ` +
          `${found.length}.`);
      }
    }
    const [change] = kinds.Change || [];
    if (change && kinds.Change.length === 1 &&
      (typeof change.option.proposal !== 'string' || change.option.proposal.trim() === '')) {
      finds.push(`Write the proposed wording of the criterion in proposal of option ` +
        `${change.place + 1} of ${who}.\nThe option has no proposal.`);
    }
    for (const { option, place, base } of kinds.Keep || []) {
      if (option.proposal !== undefined) {
        finds.push(`Remove the proposal of option ${place + 1} of ${who}.\nThe option keeps ` +
          'the criterion, so it proposes no wording.');
      }
      if (line && base !== line.base) {
        finds.push(`Write the branch of the Blocked: line in the title of option ${place + 1} ` +
          `of ${who}.\nThe line has ${short(line.base, 40)}, and the title ${short(base, 40)}.`);
      }
    }
    finds.push(...contextFinds(question, who, contradicts
      ? 'the change on the base branch that contradicts it' : 'the reason it cannot be met'));
    const item = question.about && question.about.item;
    const found = typeof item === 'string' ? ITEM.exec(item) : null;
    if (!found) {
      finds.push(`Write about.item of ${who} as a lower-case criterion id, such as ac-3.\n` +
        `It is ${valueOf(item)}.`);
      return finds;
    }
    const numbered = [...(kinds.Change || []), ...(kinds.Keep || []), ...kinds.Withdraw];
    const asked = withdraws ? Number(/[1-9][0-9]*/.exec(question.question)[0]) : null;
    if (asked !== null && asked !== Number(found[1])) {
      finds.push(`Write AC-${found[1]} in the question of ${who}, as about.item is ${item}.\n` +
        `The question has AC-${asked}.`);
    }
    for (const { place, number } of numbered) {
      if (number !== Number(found[1])) {
        finds.push(`Write AC-${found[1]} in the title of option ${place + 1} of ${who}, as ` +
          `about.item is ${item}.\nThe title has AC-${number}.`);
      }
    }
    return finds;
  }

  return { type: 'acceptance-criteria', check };
};

module.exports.contextFinds = contextFinds;
// The title of the option that keeps the criterion and asks for a fix, which lib/build.cjs
// reads in the question rule.
module.exports.ANOTHER = ANOTHER;
// The title of the option that keeps the criterion and undoes the change on the base branch,
// which types/feedback.cjs reads.
module.exports.KEEP = KEEP;
// The titles of the options that change or withdraw a criterion, which lib/build.cjs reads.
module.exports.TITLE = TITLE;
