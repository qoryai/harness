// The workflow and the round of the session of a run.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

module.exports = (lib) => {
  const { isObject } = lib;
  const { homeOf } = require('./roles.cjs')(lib);

  // lastRound reports whether the stage of the work item is in the last round of its loop, so
  // that no later round can build a change to the plan: Build then starts again at its plan. A
  // `work-item show` that fails or gives no round counts as a round left.
  function lastRound(io) {
    const { item } = lib.workItemShow(io.qory || lib.qoryPath(), io.env, io.spawn);
    const stage = isObject(item) ? item.stage : null;
    return isObject(stage) && Number.isInteger(stage.round) && Number.isInteger(stage.rounds) &&
      stage.round >= stage.rounds;
  }

  // sessionWorkflow returns the workflow of the session, qory.workflow.name of the
  // inputs.json in the harness home of the plugin of io, which no argument of a call sets, or
  // null with no home, with an inputs.json that cannot be read, or with no such name, as
  // outside a run and with a qory that writes no qory.workflow.
  function sessionWorkflow(io) {
    const home = homeOf(io.plugin);
    if (!home) return null;
    try {
      const { name } = JSON.parse(fs.readFileSync(path.join(home, 'inputs.json'), 'utf8'))
        .qory.workflow;
      return typeof name === 'string' ? name : null;
    } catch {
      return null;
    }
  }

  return { lastRound, sessionWorkflow };
};
