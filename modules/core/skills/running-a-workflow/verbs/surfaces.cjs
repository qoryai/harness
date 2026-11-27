// surfaces: the surfaces that the files of a change reach, by the surface rules of the modules.
'use strict';

const path = require('node:path');

const { cut, plural } = require('../lib/base.cjs');
const { readRules, reach } = require('../lib/surfaces.cjs');
const { changed } = require('./panel.cjs');

// At most this many unknown files are listed; one more line counts the rest.
const MOST_UNKNOWN = 20;

function surfaces(io, file) {
  const rules = readRules(io.plugin, io.env, 'surfaces');
  const paths = changed(path.resolve(io.cwd, file));
  const found = reach(rules, paths);
  const lines = found.reached.map((entry) => `Surface: ${entry.surface}, from the rules of ` +
    `${entry.module}: ${plural(entry.files.length, 'file')} of the change.`);
  for (const one of found.unknown.slice(0, MOST_UNKNOWN)) {
    lines.push(`Unknown: ${cut(one, 60)}: no surface rule matches it.`);
  }
  if (found.unknown.length > MOST_UNKNOWN) {
    lines.push(`Unknown: ${plural(found.unknown.length - MOST_UNKNOWN, 'more file')} of the ` +
      'change.');
  }
  const checked = `Checked ${plural(paths.length, 'file')} of the change`;
  io.print(lines, rules.length
    ? `${checked} against the surface rules of ${plural(rules.length, 'module')}: ` +
      `${found.unknown.length} unknown.`
    : `${checked}: no module has surface rules, so each file is unknown.`);
  return 0;
}

module.exports = {
  verbs: {
    surfaces: {
      usage: ['surfaces --files <file>'],
      args(io, what, rest) {
        if (what === '--files' && rest.length === 1 && rest[0] !== '') return null;
        return 'Give surfaces --files <file>, the file that lists the paths of the change.';
      },
      run(io, what, rest) {
        return surfaces(io, rest[0]);
      },
    },
  },
};
