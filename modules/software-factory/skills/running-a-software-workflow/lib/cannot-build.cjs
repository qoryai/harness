// The parts that a person asked for and that no way can build. The writer of a step reports
// "Blocked: cannot be built: <why>", the session of Build ends the step failed and goes on with
// the other steps, and the row of the build ledger has the line "Blocked: cannot be built:
// <text>", where <text> is the point for the person. The review session after it records the
// stop with the verb cannot-build (verbs/built.cjs), once nothing else blocks. The part stays
// unbuilt until a person asks for another round: no step of the run does it again.
'use strict';

const LINE = /^(?:\*\*)?Blocked:(?:\*\*)?[ \t]+cannot be built:[ \t]*(\S.*)$/;
// The workflows whose steps build, each with the review after it in the loop.
const BUILDS = ['implement-plan', 'implement-fast-track'];

module.exports = (lib) => {
  const { sessionWorkflow } = require('./session.cjs')(lib);
  const { accepted } = require('./rewrites.cjs')(lib);

  // stopped returns { row, text } of each part of steps that cannot be built: the newest row of
  // its step failed with the line. A later row of the step ends the stop.
  function stopped(steps) {
    const newest = new Map(steps.map((row) => [row.id, row]));
    return [...newest.values()].flatMap((row) => {
      if (row.state !== 'failed' || typeof row.report !== 'string') return [];
      const found = row.report.split(/\r\n?|\n/).map((line) => LINE.exec(line.trim()))
        .find(Boolean);
      return found ? [{ row, text: found[1] }] : [];
    });
  }

  // left returns the parts of stopped that a session of Build leaves alone: those of its own
  // run, and those of an earlier run whose stop a person accepted. Any other one is of a person
  // who asked for another round, so its step runs again. The step of the fast track is never left
  // alone, as it fixes each finding.
  const left = (io, steps) => stopped(steps).filter(({ row }) => row.id !== lib.TRACK_STEP &&
    (row.run === lib.runId(io, 'resume') || accepted(io, row)));

  // listed returns the parts that resume lists: left in a session that builds, else each one,
  // for the reviewers.
  const listed = (io, steps) => (BUILDS.includes(sessionWorkflow(io)) ? left(io, steps)
    : stopped(steps));

  return { BUILDS, left, listed, stopped };
};
