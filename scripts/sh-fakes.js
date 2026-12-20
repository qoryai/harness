// Starts the fake programs of a test, such as a fake qory, through /bin/sh. macOS checks each
// new program file the first time it starts, and that check can wait on the network for many
// minutes: the start then blocks the test, and no timeout of spawnSync can end it. /bin/sh is
// no new file, so no such check runs.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// shSpawn returns a replacement of spawnSync for the spawn option of checks.cjs and of the tool
// guard. It finds the program on the PATH of options.env, or of the process with no env, as
// spawnSync does. A program file under the folder tmp runs as `/bin/sh <file> <args>`, with the
// same options, and any other program starts as it is. started lists [file, ...args] of each
// call that ran through /bin/sh.
function shSpawn(tmp) {
  const spawn = (command, args = [], options = {}) => {
    const found = path.isAbsolute(command) ? command
      : String((options.env || process.env).PATH).split(path.delimiter)
        .map((dir) => path.join(dir, command)).find((file) => fs.existsSync(file));
    if (!found || !found.startsWith(`${tmp}${path.sep}`)) {
      return childProcess.spawnSync(command, args, options);
    }
    spawn.started.push([found, ...args]);
    return childProcess.spawnSync('/bin/sh', [found, ...args], options);
  };
  spawn.started = [];
  return spawn;
}

// pullsOf returns a replacement of spawnSync for an end check in a run with no Qory Apiary:
// it answers each `artifact pull` of a lock, the acceptance criteria, a verification, a build
// ledger or a change description with root, as qory prints the folder of its store, and gives every other call
// to next. The end check of software-factory reads those versions from a pull of its call,
// and the folder stays as the test wrote it. As a pull does, it writes an index.json when the
// folder has none.
function pullsOf(root, next = childProcess.spawnSync) {
  return (command, args = [], options = {}) => {
    if (args[0] !== 'artifact' || args[1] !== 'pull' ||
      !['acceptance-lock', 'acceptance-criteria', 'verification', 'build-ledger',
        'change-description'].includes(args[2])) {
      return next(command, args, options);
    }
    const index = path.join(root, 'index.json');
    if (!fs.existsSync(index)) fs.writeFileSync(index, JSON.stringify({ artifacts: [] }));
    return { status: 0, stdout: `${root}${path.sep}\n`, stderr: '' };
  };
}

module.exports = { shSpawn, pullsOf };
