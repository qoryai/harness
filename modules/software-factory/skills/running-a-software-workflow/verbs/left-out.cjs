// left-out: prints the parts that the steps of the build ledger left out when they ended, as
// leftItems of lib/report-build.cjs returns them, one line `- <step>, pass <N>, item <n>:
// <part>` each. In a session of Build, the submission writer says of each part whether the work
// has it now, in .reports/left-out.md, so the verb removes the list of an earlier start. In a
// review session, the acceptance reviewer judges each part, also one that the submission writer
// took as built.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

module.exports = (lib) => {
  const { LEFT_FILE, artifactFolder, cleanLine, leftItems, readLedger } = lib;
  const { headsOf } = require('../lib/start.cjs')(lib);

  function run(io) {
    const root = artifactFolder(io);
    fs.rmSync(path.join(root, LEFT_FILE), { force: true });
    const ledger = readLedger(root);
    const items = ledger ? leftItems(ledger.steps, headsOf(io, 'left-out')) : [];
    const lines = items.map(({ key, raw }) => cleanLine(`- ${key}: ${raw}`));
    io.out.write(`${(lines.length ? ['Left out by the steps:', ...lines]
      : ['Left out by the steps: none.']).join('\n')}\n`);
    return 0;
  }

  return {
    'left-out': {
      usage: ['left-out'],
      args: (io, flag) => (flag === undefined ? null : 'Give left-out no argument.'),
      run,
    },
  };
};
