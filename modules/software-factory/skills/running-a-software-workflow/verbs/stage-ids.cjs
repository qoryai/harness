// stage-ids: prints the stages where the work can start, start_stage.from of process.yaml as
// startStages of lib/template.cjs reads them, one line "Stage: <id> <name>" each, in their
// order: only when `work-item show` has the work item in no stage and index.json of the
// artifact folder has a change-description, which Qory Apiary writes for a work item that it
// took in from a change request. Its last line says whether the session picks a stage. It
// exits 0 also when it prints no stage, and it changes nothing.
'use strict';

const { startStages } = require('../lib/template.cjs');

module.exports = (lib) => {
  const { Context, Missing, artifactFolder, isObject, takenIn } = lib;

  function run(io) {
    const { item } = lib.workItemShow(lib.qoryPath(), io.env, io.spawn);
    if (!isObject(item)) {
      throw new Missing('Run stage-ids again.\n`qory work-item show` printed no work item.');
    }
    const context = new Context(artifactFolder(io), 'check', io.home);
    const stages = (isObject(item.stage) && item.stage.id) || takenIn(context) === null
      ? [] : startStages(lib);
    io.out.write(stages.map(({ id, name }) => `Stage: ${id} ${name}\n`).join(''));
    io.print([], stages.length ? 'Pick the stage where the work starts.' : 'Pick no stage.');
    return 0;
  }

  return {
    'stage-ids': {
      usage: ['stage-ids'],
      args: (io, flag) => (flag === undefined ? null : 'Give stage-ids no argument.'),
      run,
    },
  };
};
