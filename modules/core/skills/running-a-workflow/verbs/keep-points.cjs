// keep-points: moves points.json of the artifact folder into .reports/ after a session under a
// higher workflow has kept its points, so that end never reads it as the end of the run, and
// moves it back when the run ends with those points.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { Missing, artifactFolder, given } = require('../lib/base.cjs');

// The name of a kept file: lower-case letters, digits and hyphens, such as intake-2 for the
// second follow of a workflow intake.
const KEPT = /^[a-z0-9][a-z0-9-]{0,63}$/;

// The flag that moves the kept file back to points.json.
const BACK = '--back';

// move moves the regular file from to the path to, and returns { status, line }: 1 when from
// is no regular file, or when to exists, which it never overwrites.
function move(from, to, shown) {
  let stat = null;
  try {
    stat = fs.lstatSync(from);
  } catch {
    // The finding below.
  }
  if (!stat || !stat.isFile()) {
    return { status: 1, line: 'Check the file to move: it is missing or is no regular file.\n' +
      `${from} ${stat ? 'is no regular file' : 'does not exist'}.` };
  }
  try {
    const data = fs.readFileSync(from);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    // The flag wx fails when to exists, so that no file is overwritten. The new file has the
    // time of the move, so that end reads a points.json moved back as newer than the reports.
    fs.writeFileSync(to, data, { flag: 'wx' });
  } catch (error) {
    if (error.code === 'EEXIST') {
      return { status: 1, line: 'Leave the file in place: keep-points never overwrites ' +
        `one.\n${to} exists.` };
    }
    throw new Missing('Make the artifact folder readable and writable for keep-points.',
      [`${from} cannot be read, or ${to} cannot be written.`]);
  }
  try {
    fs.unlinkSync(from);
  } catch {
    throw new Missing('Make the artifact folder writable: keep-points cannot remove a file.',
      [`${from} cannot be removed; its copy is ${to}.`]);
  }
  return { status: 0, line: `Moved ${shown.from} to ${shown.to}.` };
}

// keepPoints moves <root>/points.json to <root>/.reports/points-<name>.json, or with back that
// file to <root>/points.json, as move does.
function keepPoints(root, name, back = false) {
  const top = { file: path.join(root, 'points.json'), shown: 'points.json' };
  const kept = { file: path.join(root, '.reports', `points-${name}.json`),
    shown: `.reports/points-${name}.json` };
  const [from, to] = back ? [kept, top] : [top, kept];
  return move(from.file, to.file, { from: from.shown, to: to.shown });
}

module.exports = {
  keepPoints,
  verbs: {
    'keep-points': {
      usage: [`keep-points <name> [${BACK}]`],
      args(io, what, rest) {
        if (!KEPT.test(what || '') || rest.length > 1 || (rest.length && rest[0] !== BACK)) {
          return 'Give keep-points a name of lower-case letters, digits and hyphens, and ' +
            `${BACK} or nothing.\nThe name has at most 64 characters, such as intake-2. The ` +
            `arguments are ${[what, ...rest].map(given).join(' ')}.`;
        }
        return null;
      },
      run(io, what, rest) {
        const result = keepPoints(artifactFolder(io), what, rest[0] === BACK);
        if (result.status) io.print([result.line], null);
        else io.print([], result.line);
        return result.status;
      },
    },
  },
};
