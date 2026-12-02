// The rule for the question about a change of a screen that the acceptance criteria plan no demo
// for, which the questions check runs for each question whose about is an acceptance-criteria
// output. The question has two options, written by the agent, one of each: "Add AC-N: <criterion>"
// with a proposal, and "Undo the screen change" with none. The words of the Add title after the
// id start with Demo:, in quotes or not, as the check of the new criterion. The proposal has two
// parts with a blank line between them, as the paragraphs of a context: the text of the new
// criterion, whose check is the Demo: line of the title, then the steps of its demo scenario, as
// the step table of writing-demo-scenarios has them. The about has no item, since the criterion is
// new: with no item, the proposal is the wording of a new criterion, and lib/amended.cjs gives it
// the id of the title. Its context is two Markdown paragraphs, `**Why:**` and `**Checked:**`, as
// lib/ac-question.cjs reads them. The rule reads any question with an option titled like one of the
// two answers.
'use strict';

const { contextFinds } = require('./ac-question.cjs');

const ADD = /^Add AC-[1-9][0-9]*: \S/;
// The words of an Add title after the id: the check of the new criterion, in quotes or not.
const DEMO = /^Add AC-[1-9][0-9]*: "?Demo: \S/;
// The blank line between the two parts of a proposal.
const PARTS = /\n[ \t]*\n/;
const UNDO = 'Undo the screen change';
const LABELS = { Add: 'Add AC-N', Undo: UNDO };

module.exports = (lib) => {
  const { isObject, short } = lib;

  // kindOf returns the kind of the title of an answer, or null.
  function kindOf(title) {
    if (typeof title !== 'string') return null;
    if (title === UNDO) return 'Undo';
    return ADD.test(title) ? 'Add' : null;
  }

  function check(question, who) {
    const finds = [];
    const options = (Array.isArray(question.options) ? question.options : []).filter(isObject);
    if (!options.some((option) => kindOf(option.title))) return finds;
    const count = Array.isArray(question.options) ? question.options.length : 0;
    if (count !== 2) {
      finds.push(`Give ${who} 2 options: Add AC-N and ${UNDO}.\n${who} has ${count}.`);
    }
    const kinds = { Add: [], Undo: [] };
    options.forEach((option, place) => {
      const kind = kindOf(option.title);
      if (kind) kinds[kind].push({ option, place });
    });
    for (const [kind, found] of Object.entries(kinds)) {
      if (found.length !== 1) {
        finds.push(`Give ${who} 1 option with the title "${LABELS[kind]}".\n${who} has ` +
          `${found.length}.`);
      }
    }
    for (const { option, place } of kinds.Add) {
      if (!DEMO.test(option.title)) {
        finds.push(`Write Demo: after the id in the title of option ${place + 1} of ${who}, as ` +
          `Add AC-N: "Demo: <what the demo shows>".\nThe new criterion is checked by its demo, ` +
          'and the title has no Demo: after the id.');
      }
    }
    const [add] = kinds.Add;
    if (kinds.Add.length === 1 &&
      (typeof add.option.proposal !== 'string' || add.option.proposal.trim() === '')) {
      finds.push(`Write the criterion and the steps of its demo in proposal of option ` +
        `${add.place + 1} of ${who}.\nThe option has no proposal.`);
    } else if (kinds.Add.length === 1 && add.option.proposal.trim().split(PARTS).length < 2) {
      finds.push(`Write the steps of the demo after a blank line in proposal of option ` +
        `${add.place + 1} of ${who}.\nThe proposal has no blank line, so it has the ` +
        'criterion alone.');
    }
    for (const { option, place } of kinds.Undo) {
      if ('proposal' in option) {
        finds.push(`Remove the proposal of option ${place + 1} of ${who}.\nThe option undoes ` +
          'the screen change, so it proposes no criterion.');
      }
    }
    finds.push(...contextFinds(question, who, 'the changed screen file and the missing demo'));
    const item = isObject(question.about) ? question.about.item : undefined;
    if (item !== undefined) {
      finds.push(`Remove about.item of ${who}: the question adds a criterion.\nIt is ` +
        `${typeof item === 'string' ? short(item, 40) : 'no id'}.`);
    }
    return finds;
  }

  return { type: 'acceptance-criteria', check };
};
