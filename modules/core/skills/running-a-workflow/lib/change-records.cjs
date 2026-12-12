// The record of a change that a run made to what a person approved or answered
// (writing-questions, "Record a change"): a decided question with two options, the change,
// which the run chose, and a second option that a member can pick in its place. Its
// decision.option is what changed and its reason why, and its decision.changed the kind of
// the change. A member reads the record in the work item's Decisions. The forms are data:
// change-records.json in the folder of this skill has the second option of most kinds and
// the kind of an answer, and a module adds the kinds of its outputs through the registry
// (changeKinds). decision.changed names the
// kind; a kind of an answer has follows, and any other kind is about an item of its type. A
// kind may have its own second option, and fixed words, `change` and `why`, which the record
// states as they are, with <ID> the item in upper case and <words> its words.
'use strict';

const path = require('node:path');

const { isObject, short } = require('./base.cjs');

const DATA = require(path.join(__dirname, '..', 'change-records.json'));

// The form of the name of a kind, which decision.changed holds: the pattern of
// `$defs/decision/properties/changed` in qory's contracts/harness/v1/questions.schema.json.
const KIND_NAME = /^[a-z][a-z0-9_]{0,31}$/;

// secondOf returns the second option of kind: its own, or the undo option of DATA.
const secondOf = (kind) => (kind && isObject(kind.second) ? kind.second : DATA.undo);

// isRecord reports whether question is a record of a change: its decision has changed, or
// one of its options is the second option of a kind of kinds or the undo option of DATA, in
// any state, since a member may answer a record.
function isRecord(question, kinds = []) {
  if (!isObject(question)) return false;
  if (isObject(question.decision) && 'changed' in question.decision) return true;
  const titles = new Set([DATA.undo.title, ...kinds.map((kind) => secondOf(kind).title)]);
  return Array.isArray(question.options) &&
    question.options.some((option) => isObject(option) && titles.has(option.title));
}

// formOf returns the regular expression of text, a form of a kind: <ID> is the item in upper
// case, and <words> are one or more characters, double quotes included, since the form is
// whole.
function formOf(text, item) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped.replace('<ID>', String(item).toUpperCase())
    .replace('<words>', '.+')}$`);
}

// kindOf returns the kind of record that its decision.changed names, from kinds, or null.
function kindOf(record, kinds) {
  const changed = isObject(record.decision) ? record.decision.changed : undefined;
  return kinds.find((kind) => kind.kind === changed) || null;
}

// itemOf returns the item of record that its question quotes: about.item, or undefined.
const itemOf = (record) => (isObject(record.about) && typeof record.about.item === 'string'
  ? record.about.item : undefined);

// check finds what breaks the form of record, a new record of a change named which, in list,
// the questions of the draft. added are the kinds that the modules add.
function check(run, which, record, list, added = []) {
  const kinds = [...DATA.kinds, ...added];
  if (!isRecord(record, kinds)) return;
  run.did('records of changes');
  const who = short(which, 24);
  const decision = isObject(record.decision) ? record.decision : {};
  const kind = kindOf(record, kinds);
  if (record.state !== 'decided') {
    run.find(`Set the state of the record ${who} to decided.\nA run adds a record of a change ` +
      'as a decided question.');
  }
  if (!kind) {
    run.find(`Set decision.changed of the record ${who} to the kind of its change.\nIt is ` +
      `${short(JSON.stringify(decision.changed) || 'missing', 40)}, and the kinds are ` +
      `${kinds.map((one) => one.kind).join(', ')}.`);
  }
  const second = secondOf(kind);
  const options = Array.isArray(record.options) ? record.options.filter(isObject) : [];
  if (options.length !== 2) {
    run.find(`Give the record ${who} 2 options: the change, then ${second.title}.\n` +
      `It has ${options.length}.`);
  }
  if (!options[1] || options[1].title !== second.title ||
    options[1].explanation !== second.explanation || 'recommended' in options[1] ||
    'proposal' in options[1]) {
    run.find(`Write option 2 of the record ${who} as its second option, with no other ` +
      `member.\nIt has the title "${second.title}" and the explanation ` +
      `"${second.explanation}".`);
  }
  const change = options[0];
  if (!change || change.title === second.title || decision.option !== change.title ||
    change.explanation !== decision.reason) {
    run.find(`Write the change as option 1 of the record ${who}, with the reason as its ` +
      'explanation.\nThe decision picks option 1, and its reason is that explanation.');
  }
  const item = itemOf(record);
  if (kind && kind.change) {
    // The fixed words of a kind are its module's data, which a member reads as they are.
    if (typeof decision.option !== 'string' || !formOf(kind.change, item).test(decision.option)) {
      run.find(`Write the change of the record ${who} in the fixed words of ${kind.kind}.\n` +
        `They are "${kind.change}".`);
    }
    if (decision.reason !== kind.why) {
      run.find(`Write the fixed reason of the record ${who}.\nIt is "${kind.why}"`);
    }
  }
  if (!kind) return;
  if (kind.follows) {
    const answered = Array.isArray(record.follows)
      ? list.find((one) => isObject(one) && one.id === record.follows[0]) : undefined;
    if (!Array.isArray(record.follows) || record.follows.length !== 1 || !answered ||
      !(answered.state === 'answered' || (Array.isArray(answered.history) &&
        answered.history.length))) {
      run.find(`List in follows of the record ${who} only the answered question it meets.\n` +
        `A change of the kind ${kind.kind} meets that answer another way.`);
    }
  } else if (!isObject(record.about) || record.about.type !== kind.type || !item) {
    run.find(`Set about of the record ${who} to an item of ${kind.type}.\nA change of the ` +
      `kind ${kind.kind} is about the item that changed.`);
    return;
  }
  const form = formOf(kind.question, item || '');
  if (typeof record.question !== 'string' || !form.test(record.question)) {
    const example = kind.question.replace('<ID>', String(item || 'the item').toUpperCase());
    run.find(`Write the question of the record ${who} as ${short(example, 60)}\nIt is ` +
      `${short(String(record.question), 60)}.`);
  }
}

module.exports = { DATA, KIND_NAME, isRecord, check, kindOf, secondOf };
