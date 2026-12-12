// A demo scenario that is due: the questions have a record of a change of the scenario (a
// kind of change-kinds.json whose type is demo-scenarios), and no version of the demo
// scenarios is later than the last word on it. A session of plan-implementation records the change
// of a scenario before it pushes the criteria with the new words of the criterion that the
// scenario shows (workflow-plan-implementation, "A criterion that a demo checks"), and the push of
// the scenarios comes last. When that push fails, or the session ends between the two
// pushes, the criteria have the new words and the scenario the earlier ones. And when a
// member picks the second option of such a record, the undo, the criterion keeps its words,
// as its record stands, so the scenario is written again from the criterion as it stands.
// Both end with the next version of the demo scenarios, which each session of plan-implementation
// pushes for such a record, also with the text that the newest version has.
//
// The last word is the time of the member's answer for an undone record, else the time of
// the record. A withdrawn record is no word. The check at the end of a session of
// plan-implementation finds each due scenario: its result has a line for the session and no
// point, so no member reads it, and at the third failed check the session ends with no
// verdict, and the next run finds the scenario again.
'use strict';

const path = require('node:path');

const { isMap, readQory } = require('./repository-settings.cjs');
// The kinds of a record of a change of this module, for an end check with no registry.
const OWN_KINDS = require('../change-kinds.json');

// The type of the output of a demo scenario, and the workflow whose session writes it for a
// record: RECORDED_BY of lib/criteria-limit.cjs.
const TYPE = 'demo-scenarios';
const WORKFLOW = 'plan-implementation';

module.exports = (lib) => {
  // due returns the ids of the scenarios of context that are due, in the order of the
  // questions. A version of the demo scenarios counts when its time is later than the last
  // word: a run takes the time of a record as the largest `at` of index.json, which can be
  // the time of an earlier version of the scenarios.
  function due(context, plugin) {
    const kinds = lib.changeKindsOf(plugin, OWN_KINDS).filter((kind) => kind.type === TYPE);
    const found = context.newest('questions', 'questions.json');
    let list = [];
    try {
      const data = JSON.parse(found ? found.text : '{}');
      list = Array.isArray(data.questions) ? data.questions.filter(lib.isObject) : [];
    } catch {
      list = [];
    }
    const times = lib.countedOf(context, TYPE).map((one) => lib.timeOf(one.at));
    const out = [];
    for (const one of list) {
      const kind = lib.isObject(one.decision) && kinds.find((each) =>
        each.kind === one.decision.changed);
      if (!kind || one.state === 'withdrawn' || !lib.isObject(one.about) ||
        one.about.type !== TYPE || typeof one.about.item !== 'string') continue;
      const undone = one.state === 'answered' && lib.isObject(one.answer) &&
        one.answer.option === lib.changeSecond(kind).title;
      const word = lib.timeOf(undone ? one.answer.at : one.decision.at);
      // A time that does not parse is later than every version.
      if (!times.some((time) => time > word) && !out.includes(one.about.item)) {
        out.push(one.about.item);
      }
    }
    return out;
  }

  // end returns a result of the check at the end for each scenario that is due, in a
  // session of WORKFLOW in a run: the inputs.json of the harness home of io names the
  // workflow. Any other session, and a store that cannot be read, has none; nor has a
  // session whose inputs.json or key shapes cannot be used, which the end check finds
  // by itself (keyShapesEnd of workflow-checks.cjs).
  function end(io) {
    const home = io.plugin ? lib.pluginHome(io.plugin) : null;
    if (!home) return [];
    let ids = [];
    try {
      const got = readQory(home, path.join(home, 'inputs.json'), io.env);
      if (!got.qory || !isMap(got.qory.workflow) || got.qory.workflow.name !== WORKFLOW) {
        return [];
      }
      ids = due(new lib.Context(io.root, 'check', io.home), io.plugin);
    } catch (error) {
      if (!(error instanceof lib.Missing)) throw error;
    }
    return ids.map((id) => ({
      line: `Write ${id} again from its criteria, and push the demo scenarios.\nThe ` +
        `questions have a change of ${id}, and no version of the demo scenarios is later ` +
        'than it: workflow-plan-implementation, "A criterion that a demo checks".',
      point: null,
    }));
  }

  return { due, end };
};
