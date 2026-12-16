// The reader of a workflow hook's program, which the verb hooks of core runs: the file at the
// hook's path in qory.branch_base.commit of inputs.json, the commit where the work branch was
// cut from the target's history, so that no commit of the run runs as the program. git show
// writes it into the folder that the verb gives.
// shortcut: qory reads the programs at target_version, which inputs.json does not list, and
// branch_base is the nearest commit that it lists; read target_version once inputs.json has it.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('./git.cjs');

module.exports = (lib) => {
  const starts = require('./start.cjs')(lib);
  return (io, hook, folder) => {
    const qory = starts.homeQory(io, 'hooks');
    const base = qory && qory.branch_base && qory.branch_base.commit;
    if (typeof base !== 'string' || !git.COMMIT.test(base)) {
      return { cause: 'inputs.json has no qory.branch_base.commit to read its program from' };
    }
    const shown = git.git(io.cwd, ['show', `${base}:${hook.run[0]}`], { env: io.env, raw: true });
    if (shown.error || shown.status !== 0) {
      return { cause: `its program is not a file in the commit ${base.slice(0, 12)}` };
    }
    const file = path.join(folder, `${hook.index}-${path.basename(hook.run[0])}`);
    fs.writeFileSync(file, shown.stdout, { mode: 0o755 });
    return { file };
  };
};
