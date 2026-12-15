// A criterion that a point of a person's comment added, and whose record is due: the newest
// feedback has a fix point of the acceptance criteria with `criterion: add`, the newest
// criteria have the criterion of its item, and the questions have no record of a change
// about it, of a kind that opens a criterion (change-kinds.json). A session of
// plan-implementation pushes the criteria with the new criterion first and its record after,
// as "A person's comment on a criterion" of
// workflow-plan-implementation (SKILL.md:148-152: "For an add, push the criteria first") lists:
// Qory Apiary takes a record only about a criterion that a stored version has. When the push of
// the record fails, or the session ends between the two pushes, no person is told of the
// new criterion.
//
// A withdrawn record is no record; one that a member answered is. The check at the end of a
// session of plan-implementation finds each such criterion: its result has a line for the session
// and no point, so no member reads it, and at the third failed check the session ends with
// no verdict, and the next run finds the criterion again.
//
// The artifact folder has the criteria of the last pull. A session that pushed the criteria
// and did not pull has the new criterion in Qory Apiary alone, so for each added criterion
// with no record that the folder does not have, the check pulls the criteria and reads the
// pulled version. When that pull fails, it finds the criterion too: it cannot tell.
'use strict';

const childProcess = require('node:child_process');
const path = require('node:path');

const { isMap, readQory } = require('./repository-settings.cjs');
// The kinds of a record of a change of this module, for an end check with no registry.
const OWN_KINDS = require('../change-kinds.json');

// The type of the criteria, and the workflow whose session adds a criterion for a point:
// RECORDED_BY of lib/criteria-limit.cjs.
const TYPE = 'acceptance-criteria';
const WORKFLOW = 'plan-implementation';
// The most milliseconds of the pull of the criteria: the end hook counts it in its time
// (verbs/end.cjs of core), as that of the questions in lib/blocked-criterion.cjs.
const PULL_MS = 5000;

module.exports = (lib) => {
  // due returns the ids of the criteria of context whose record is due, in the order of
  // the points. With pulled, a function, it reads the criteria of the folder that pulled
  // returns when the criteria of context lack an added criterion with no record, and
  // returns { unknown } with those ids when pulled returns null.
  function due(context, plugin, pulled = null) {
    const kinds = lib.changeKindsOf(plugin, OWN_KINDS).filter((kind) => kind.opens === true)
      .map((kind) => kind.kind);
    const adds = lib.storedFeedback(context).points.filter((point) => point.sort === 'fix' &&
      point.output === TYPE && point.criterion === 'add').map((point) => point.item);
    if (!adds.length) return [];
    const criteria = context.newest(TYPE, 'acceptance-criteria.json');
    const live = new Set(criteria ? lib.liveIn(criteria.text).map((one) => one.id) : []);
    const found = context.newest('questions', 'questions.json');
    let list = [];
    try {
      const data = JSON.parse(found ? found.text : '{}');
      list = Array.isArray(data.questions) ? data.questions.filter(lib.isObject) : [];
    } catch {
      list = [];
    }
    const recorded = new Set(list.filter((one) => lib.isObject(one.decision) &&
      kinds.includes(one.decision.changed) && one.state !== 'withdrawn' &&
      lib.isObject(one.about) && one.about.type === TYPE).map((one) => one.about.item));
    const open = [...new Set(adds)].filter((id) => !recorded.has(id));
    if (pulled && open.some((id) => !live.has(id))) {
      const fresh = pulled();
      if (fresh === null) return { unknown: open.filter((id) => !live.has(id)) };
      for (const one of fresh) live.add(one);
    }
    return open.filter((id) => live.has(id));
  }

  // stored returns the ids of the live criteria that Qory Apiary has, by a fresh `qory
  // artifact pull acceptance-criteria`, or null when the pull fails, takes more than
  // PULL_MS, or its folder cannot be read.
  function stored(io) {
    const ran = (io.spawn || childProcess.spawnSync)(lib.qoryPath(),
      ['artifact', 'pull', TYPE], { env: io.env || process.env, encoding: 'utf8',
        timeout: PULL_MS });
    if (!ran || ran.error || ran.status !== 0) return null;
    const dir = (ran.stdout || '').trim().split('\n').at(-1).trim();
    if (!path.isAbsolute(dir)) return null;
    try {
      const newest = new lib.Context(dir, 'check', null).newest(TYPE,
        'acceptance-criteria.json');
      return newest ? lib.liveIn(newest.text).map((one) => one.id) : [];
    } catch {
      return null;
    }
  }

  // end returns a result of the check at the end for each criterion whose record is due, in
  // a session of WORKFLOW in a run, as end of lib/demo-due.cjs reads the session: any other
  // session, a store that cannot be read, and a session whose inputs.json or key shapes
  // cannot be used, have none.
  function end(io) {
    const home = io.plugin ? lib.pluginHome(io.plugin) : null;
    if (!home) return [];
    let ids = [];
    try {
      const got = readQory(home, path.join(home, 'inputs.json'), io.env);
      if (!got.qory || !isMap(got.qory.workflow) || got.qory.workflow.name !== WORKFLOW) {
        return [];
      }
      ids = due(new lib.Context(io.root, 'check', io.home), io.plugin, () => stored(io));
    } catch (error) {
      if (!(error instanceof lib.Missing)) throw error;
    }
    if (!Array.isArray(ids)) {
      return ids.unknown.map((id) => ({
        line: `Run \`qory artifact pull\`, then end the session again.\nA point of a ` +
          `person's comment adds ${id}, and the check could not read from Qory Apiary ` +
          'whether the criteria have it.',
        point: null,
      }));
    }
    return ids.map((id) => ({
      line: `Record the change for ${id}, and push the questions.\nA point of a person's ` +
        `comment added ${id}, and the questions have no record of it: ` +
        'workflow-plan-implementation, "A person\'s comment that adds or removes a criterion".',
      point: null,
    }));
  }

  return { due, end };
};
