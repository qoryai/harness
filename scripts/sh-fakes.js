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

module.exports = { shSpawn };
