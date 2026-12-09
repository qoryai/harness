// The record of a change that a run made to what a person approved, answered or accepted
// (writing-questions, "Record a change"): a decided question with two options, the change,
// which the run chose, and the option that undoes it. Its decision.option is what changed and
// its reason why, one sentence each. A member reads the record in the work item's Decisions
// and can pick the undo option. The forms are data: change-records.json in the folder of this
// skill has the undo option, the word limit and the kind of an answer, and a module adds the
// kinds of its outputs through the registry (changeKinds), such as an item of one of its
// outputs. Each kind is told by the about and follows of the question: an answer
// by follows, any other kind by about.type with an item. A kind with fixed words has
// `change` and `why`, which the record states as they are, with <ID> the item in upper case
// and <words> its words in quotes: of the kinds of one type, the one whose change the record
// states, else the one with none.
'use strict';

const path = require('node:path');

const { isObject, short } = require('./base.cjs');
const { MARKDOWN, bareId, sentences, words } = require('./markdown.cjs');

const DATA = require(path.join(__dirname, '..', 'change-records.json'));

// A file name, with or without its folders, such as src/export.ts or export.ts: a word with a
// slash between two names, or a name in lower case with an extension of 1 to 5 letters or
// digits that has a letter. "Node.js" starts with a capital, and "1.5" has no letter after
// its dot, so neither is a file name.
const FILE = /(?:^|[\s("'`])(?:[\w.-]+\/[\w./-]*[\w-]|[a-z0-9][a-z0-9_-]*\.(?=[a-z0-9]*[a-z])[a-z0-9]{1,5})(?=$|[\s)"'`,.;:!?])/;
// A code of the run that a member does not know: the id of a question, such as q4, and a
// public id of Qory Apiary, such as an_01jc4t9x.
const CODE = /(?:^|[^\w-])(?:q[0-9]+|[a-z]{2}_[0-9a-z]{6,})(?![\w-])/;

// isRecord reports whether question is a record of a change: decided, with the undo option
// of DATA as an option.
function isRecord(question) {
  return isObject(question) && question.state === 'decided' &&
    Array.isArray(question.options) && question.options.some((option) => isObject(option) &&
      option.title === DATA.undo.title);
}

// formOf returns the regular expression of the question of kind, or of its text: <ID> is the
// item in upper case, and <words> are words in quotes, one or more characters.
function formOf(kind, item, text = kind.question) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escaped.replace('<ID>', String(item).toUpperCase())
    .replace('<words>', '[^"]+')}$`);
}

// sentence checks text, what changed or why, named subject, as one short sentence for a
// member: plain text, one sentence that ends with a full stop, at most DATA.words words, with
// no file name, no code of the run, and words in quotes beside the id of an item.
function sentence(run, text, subject, prefixes) {
  if (typeof text !== 'string' || !text.trim()) {
    run.find(`Write ${subject} as one sentence.`);
    return;
  }
  const count = sentences(text);
  if (count !== 1) run.find(`Write ${subject} as one sentence.\nIt has ${count}.`);
  if (!/\.$/.test(text)) run.find(`End ${subject} with a full stop.`);
  if (words(text) > DATA.words) {
    run.find(`Cut ${subject} to ${DATA.words} words.\nIt has ${words(text)}.`);
  }
  if (MARKDOWN.test(text)) run.find(`Write ${subject} as plain text, with no Markdown mark.`);
  if (FILE.test(text)) {
    run.find(`Remove the file name from ${subject}.\nName what the file does for the member in ` +
      'its place.');
  }
  if (CODE.test(text)) {
    run.find(`Remove the code from ${subject}.\nA member does not know the ids of questions and ` +
      'of notes: name the question or the note by its words.');
  }
  const id = bareId(text, { prefixes, questions: false });
  if (id) run.find(`Quote the words of ${short(id, 24)} beside it in ${subject}.`);
}

// kindOf returns the kind of record, by its follows and about, from kinds, or null. Of the
// kinds of one type, it returns the one whose fixed change the decision states, else the one
// with no fixed words.
function kindOf(record, kinds) {
  const decision = isObject(record.decision) ? record.decision : {};
  const about = isObject(record.about) ? record.about : {};
  const ofType = (Array.isArray(record.follows) && record.follows.length)
    ? kinds.filter((kind) => kind.follows)
    : typeof about.item === 'string'
      ? kinds.filter((kind) => !kind.follows && kind.type === about.type) : [];
  return ofType.find((kind) => kind.change && typeof decision.option === 'string' &&
    formOf(kind, about.item, kind.change).test(decision.option)) ||
    ofType.find((kind) => !kind.change) || null;
}

// check finds what breaks the form of record, a new record of a change named which, in list,
// the questions of the draft. added are the kinds that the modules add, and prefixes the ids
// of items that they give.
function check(run, which, record, list, added = [], prefixes = []) {
  if (!isRecord(record)) return;
  run.did('records of changes');
  const who = short(which, 24);
  const kinds = [...DATA.kinds, ...added];
  const options = record.options.filter(isObject);
  if (record.options.length !== 2) {
    run.find(`Give the record ${who} 2 options: the change, then ${DATA.undo.title}.\n` +
      `It has ${record.options.length}.`);
  }
  const undo = options.findIndex((option) => option.title === DATA.undo.title);
  if (undo !== 1 || options[1].explanation !== DATA.undo.explanation ||
    'recommended' in options[1] || 'proposal' in options[1]) {
    run.find(`Write option 2 of the record ${who} as the undo option, with no other member.\n` +
      `The undo option has the title "${DATA.undo.title}" and the explanation ` +
      `"${DATA.undo.explanation}".`);
  }
  const change = options[0];
  const decision = isObject(record.decision) ? record.decision : {};
  if (!change || change.title === DATA.undo.title || decision.option !== change.title ||
    change.explanation !== decision.reason) {
    run.find(`Write the change as option 1 of the record ${who}, with the reason as its ` +
      'explanation.\nThe decision picks option 1, and its reason is that explanation.');
  }
  const kind = kindOf(record, kinds);
  // The fixed words of a kind are its module's data, which a member reads as they are.
  if (!kind || !kind.change) {
    sentence(run, decision.option, `the change in the record ${who}`, prefixes);
    sentence(run, decision.reason, `the reason of the record ${who}`, prefixes);
  } else if (decision.reason !== kind.why) {
    run.find(`Write the fixed reason of its change in the record ${who}.\nIt is "${kind.why}"`);
  }
  if (!kind) {
    const types = [...new Set(kinds.filter((one) => !one.follows).map((one) => one.type))];
    run.find(`Give the record ${who} follows, or an about with an item.\nfollows has the id ` +
      'of the answered question that the change meets another way, and about the output that ' +
      `changed${types.length ? `: ${types.join(' or ')}` : ''}.`);
    return;
  }
  if (kind.follows) {
    const answered = list.find((one) => isObject(one) && one.id === record.follows[0]);
    if (record.follows.length !== 1 || !answered ||
      !(answered.state === 'answered' || (Array.isArray(answered.history) &&
        answered.history.length))) {
      run.find(`List in follows of the record ${who} only the answered question it meets.\n` +
        'The change meets that answer another way.');
    }
  }
  const form = formOf(kind, isObject(record.about) ? record.about.item : '');
  if (typeof record.question !== 'string' || !form.test(record.question)) {
    run.find(`Write the question of the record ${who} as ` +
      `${kind.question.replace('<ID>', 'AC-3')}.\nIt is ${short(String(record.question), 60)}.`);
  }
}

module.exports = { DATA, isRecord, check, kindOf };
