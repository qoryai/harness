// verdict: the flags of `qory run verdict passed` that pick the stage where a work item starts.
'use strict';

const { hex, quote, short } = require('../lib/base.cjs');
const { OFF_LINE } = require('../lib/findings.cjs');
const { STAGE_ID, startStages } = require('../lib/stages.cjs');

const FLAGS = ['--stage', '--stage-reason'];

// The most characters of the reason, counted by code point, as qory run verdict counts them.
const REASON = 300;

// stageFindings returns the findings on id, the value of --stage, against the stages
// where the work can start.
function stageFindings(id, plugin) {
  if (!STAGE_ID.test(id)) {
    return [`Set --stage to a stage's id, such as st_0000000001.\nThe value is ${quote(id)}.`];
  }
  const ids = startStages(plugin).map((one) => one.id);
  return ids.includes(id) ? [] : ['Set --stage to the id of a stage where work can ' +
    `start.\nThe value is ${id}. The stages are:\n${ids.join(', ')}.`];
}

// reasonFindings returns the findings on reason, the value of --stage-reason, by the rules of
// checkLine of qory (cmd/artifact.go), and no stricter one.
function reasonFindings(reason) {
  const size = [...reason].length;
  if (!size) {
    return [`Set --stage-reason to one sentence on one line, 1 to ${REASON} characters.`];
  }
  if (size > REASON) {
    return [`Shorten --stage-reason to at most ${REASON} characters.\nThe reason has ${size}.`];
  }
  const found = OFF_LINE.exec(reason);
  if (!found) return [];
  return [/[\t\r\n]/.test(found[0])
    ? `Write --stage-reason on one line.\nThe reason has the character ${hex(found[0])}.`
    : `Remove the character ${hex(found[0])} from --stage-reason.`];
}

module.exports = {
  verbs: {
    verdict: {
      usage: ['verdict passed --stage <id> --stage-reason <text>'],
      args(io, what, rest) {
        const flags = [rest[0], rest[2]].sort();
        if (what === 'passed' && rest.length === 4 && FLAGS.every((flag, at) =>
          flag === flags[at])) return null;
        return 'Give verdict passed --stage <id> --stage-reason <text>.';
      },
      run(io, what, rest) {
        const value = (flag) => rest[rest[0] === flag ? 1 : 3];
        const id = value('--stage');
        const findings = [...stageFindings(id, io.plugin),
          ...reasonFindings(value('--stage-reason'))];
        io.print(findings, `Checked the stage ${short(id)} and its reason.`);
        return findings.length ? 1 : 0;
      },
    },
  },
};
