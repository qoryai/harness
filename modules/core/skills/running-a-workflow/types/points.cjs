// The check of points.json, the points of an escalate verdict, which no push sends.
'use strict';

const { isObject, jsonKind, parseJson, quote, sized, valueText } = require('../lib/base.cjs');
const { characters } = require('../lib/markdown.cjs');

// The form of a point, as contracts/harness/v1/verdict.schema.json of qory defines it: qory
// checks points.json against that schema before it sends the verdict. This check also runs
// before that command, and adds the open question, which the schema cannot check. fix, the
// step for the person, is optional on a point run_again or go_back only. variables, the names
// of the variables that a check needs and that are not set, is optional on a point run_again
// only. A point go_back comes only with changes-requested: the stage starts again at its first
// workflow, so a list with a point answer, which goes with escalate, has none.
const POINT_KEYS = ['text', 'action', 'question', 'fix', 'variables'];

const ACTIONS = ['answer', 'run_again', 'go_back'];
// The actions of a point with no question, which may have a fix.
const ROUND_ACTIONS = ['run_again', 'go_back'];

const POINT_TEXT = 500;

const MAX_POINTS = 20;

const QUESTION_ID = /^[a-z0-9-]{1,32}$/;

// A name of variables, and the most names of one point.
// shortcut: the pattern of a variable name of Qory Apiary, until qory's verdict schema states
// its own; then take the pattern and the most names from that schema.
const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_VARIABLES = 32;

// registryOf returns the registry of plugin, or one with no types and no ids, and only the
// finding kinds of core, when it cannot load.
function registryOf(plugin) {
  const none = { types: [], ids: [], items: [], questionRules: [], changeKinds: [], points: [],
    finding_kinds: require('../lib/findings.cjs').findingKinds() };
  if (!plugin) return none;
  try {
    return require('../lib/registry.cjs').loadRegistry(plugin);
  } catch {
    return none;
  }
}

// pointText checks text, the text or the fix of a point, against qory's verdict format: one
// line of 1 to 500 characters. subject is what each finding names, such as "the text of point
// 2", and file and where locate a character.
function pointText(run, text, { subject, file, where }) {
  sized(run, text, subject, POINT_TEXT);
  if (typeof text !== 'string') return;
  characters(run, file, where, text, { oneLine: true });
}

// pointCheck checks one point, which "point <place>" names in each finding, against the open
// question ids in open.
function pointCheck(run, point, place, open) {
  const which = `point ${place}`;
  if (!isObject(point)) {
    run.find(`Write ${which} of points.json as an object: it is ${jsonKind(point)}.`);
    return;
  }
  run.did('members');
  for (const key of Object.keys(point)) {
    if (!POINT_KEYS.includes(key)) {
      run.find(`Remove ${key} from ${which}: a point has only text, action, question, fix and ` +
        'variables.');
    }
  }
  // running-a-workflow (SKILL.md:186: "one line of 1 to 500 characters"): the text is
  // one line of 1 to 500 characters.
  run.did('texts');
  const { text, action, question } = point;
  pointText(run, text, { subject: `the text of ${which}`, file: 'points.json',
    where: `text of ${which}` });
  // running-a-workflow (SKILL.md:191: "the id of an open question"): an answer point
  // has the id of an open question of the draft questions.json, and a run_again point none.
  run.did('actions');
  if (!ACTIONS.includes(action)) {
    run.find(`Set the action of ${which} to answer, run_again or go_back.\nThe action of ` +
      `${which} is ` +
      `${valueText(action)}.`);
  }
  if (action === 'answer') {
    if (question === undefined) {
      run.find(`Add question to ${which}: a point with the action answer has the id of an ` +
        `open question.`);
    } else if (typeof question !== 'string' || !QUESTION_ID.test(question)) {
      run.find(`Set the question of ${which} to an id of 1 to 32 lower-case letters, digits ` +
        `and hyphens.\nThe question of ${which} is ${valueText(question)}.`);
    } else if (!open.has(question)) {
      run.find(`Set the question of ${which} to the id of an open question in ` +
        `questions.json.\n${quote(question)} is none.`);
    }
  } else if (ROUND_ACTIONS.includes(action) && question !== undefined) {
    run.find(`Remove question from ${which}: a point with the action ${action} has none.`);
  }
  if (point.variables !== undefined) variablesCheck(run, point.variables, which, action);
  if (point.fix === undefined) return;
  if (!ROUND_ACTIONS.includes(action)) {
    run.find(`Remove fix from ${which}: only a point with the action run_again or go_back ` +
      'has one.');
    return;
  }
  pointText(run, point.fix, { subject: `the fix of ${which}`, file: 'points.json',
    where: `fix of ${which}` });
}

// variablesCheck checks variables, the member of the point which, against qory's verdict
// format: only with the action run_again, a list of 1 to MAX_VARIABLES different names.
function variablesCheck(run, variables, which, action) {
  if (action !== 'run_again') {
    run.find(`Remove variables from ${which}: only a point with the action run_again has them.`);
    return;
  }
  if (!Array.isArray(variables) || variables.length < 1 || variables.length > MAX_VARIABLES) {
    run.find(`Set the variables of ${which} to a list of 1 to ${MAX_VARIABLES} names.\n` +
      `The variables of ${which} are ${Array.isArray(variables)
        ? `a list of ${variables.length}` : jsonKind(variables)}.`);
    return;
  }
  const bad = variables.find((one) => typeof one !== 'string' || !VARIABLE_NAME.test(one));
  if (bad !== undefined) {
    run.find(`Set each variable of ${which} to a name of letters, digits and _, not first a ` +
      `digit.\n${valueText(bad)} is not one.`);
  }
  const twice = variables.find((one, at) => variables.indexOf(one) !== at);
  if (twice !== undefined) {
    run.find(`Name each variable of ${which} once.\n${valueText(twice)} is there twice.`);
  }
}

// openQuestions returns the ids of the open questions of the run: questions.json at the top
// of the artifact folder, else the newest version, as Context.questions reads them.
function openQuestions(context) {
  return new Set(context.questions()
    .filter((question) => question.state === 'open' && typeof question.id === 'string')
    .map((question) => question.id));
}

function pointsCheck(run, files) {
  const list = parseJson(files.get('points.json'), 'points.json', null);
  run.did('list');
  if (!Array.isArray(list)) {
    run.find(`Write points.json as a JSON list of points: it is ${jsonKind(list)}.`);
    return;
  }
  if (list.length < 1 || list.length > MAX_POINTS) {
    run.find(`Write 1 to ${MAX_POINTS} points in points.json: it has ${list.length}.`);
  }
  const open = list.some((point) => isObject(point) && point.action === 'answer')
    ? openQuestions(run.context)
    : new Set();
  const registry = registryOf(run.context.plugin);
  list.forEach((point, place) => pointCheck(run, point, place + 1, open));
  // qory refuses a point go_back with escalate, the verdict of a list with a point answer.
  const has = (action) => list.some((point) => isObject(point) && point.action === action);
  if (has('answer') && has('go_back')) {
    run.find('Write each go_back point as run_again, or remove the answer points.\nA list ' +
      'with an answer point ends with escalate, which takes no go_back point.');
  }
  for (const rule of registry.points || []) rule(run, list, run.context);
}

// The type of points.json, which only check takes.
const pointsType = { type: 'points', main: 'points.json', check: pointsCheck };

module.exports = {
  pointsType,
  POINT_TEXT, MAX_POINTS, MAX_VARIABLES, VARIABLE_NAME, pointCheck, openQuestions, pointsCheck,
  registryOf,
};
