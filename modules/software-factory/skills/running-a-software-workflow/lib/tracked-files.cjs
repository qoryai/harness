// The lister of the files of the working folder that the verb notes --tree of core reads
// through the registry: the files that git tracks there, and in each other folder of the run.
// shortcut: the list leaves out the folders of the destinations and of .qory/repositories,
// which git ls-files of the working folder does not list; add them when a start reads them.
// shortcut: a list over MAX_LIST of lib/git.cjs, 256 MiB or about 2.5 million paths, fails
// as any git fault does; read the list in parts when a working folder has more files.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('./git.cjs');

// The fix of a call of git ls-files that fails.
const FIX = 'Make git ls-files work in the working folder, then run notes again';

module.exports = (lib) => {
  // listed returns the paths of the files that git ls-files lists in the folder cwd, each
  // from cwd, or null when cwd is in no work tree of git or git does not start.
  function listed(cwd, env) {
    const inside = git.git(cwd, ['rev-parse', '--is-inside-work-tree'], { env });
    if (inside.error && inside.error.code === 'ENOENT') return null;
    if (!inside.error && inside.status === 0 && inside.stdout.trim() !== 'true') return null;
    if (!inside.error && inside.status !== 0 &&
      /not a git repository/.test(String(inside.stderr || ''))) {
      return null;
    }
    const out = git.ok(lib.Missing, cwd, ['ls-files', '-z'], FIX,
      { env, raw: true, maxBuffer: git.MAX_LIST });
    return git.names(out).map((one) => one.text);
  }

  // realOf returns the real path of folder, or null when it does not exist.
  function realOf(folder) {
    try {
      return fs.realpathSync(folder);
    } catch {
      return null;
    }
  }

  // ownTop reports whether folder is the top of a checkout of its own, not a folder of the
  // checkout around it.
  function ownTop(folder, env) {
    const real = realOf(folder);
    if (real === null) return false;
    const ran = git.git(real, ['rev-parse', '--show-toplevel'], { env });
    return !ran.error && ran.status === 0 && realOf(ran.stdout.trim()) === real;
  }

  // otherFolders returns the folders of the run other than the working folder: each folder of
  // qory.change_requests of inputs.json of the harness home of plugin, a path from the top of
  // the working folder other than ".", once, in the order of the list. Outside a run, or with
  // no such entry, it is empty.
  function otherFolders(env, plugin) {
    if (!plugin) return [];
    const qory = require('./start.cjs')(lib).homeQory({ plugin, env }, 'notes');
    const entries = qory && Array.isArray(qory.change_requests) ? qory.change_requests : [];
    const folders = entries.filter((one) => lib.isObject(one) && typeof one.folder === 'string')
      .map((one) => one.folder)
      .filter((one) => one !== '.' && one !== '' && !path.isAbsolute(one) &&
        !one.split(/[\\/]/).includes('..'));
    return [...new Set(folders)];
  }

  // trackedFiles returns the lister: for the working folder cwd, the paths of the files that
  // git ls-files lists, each from cwd, or null when cwd is in no work tree of git or git does
  // not start, so that the lister of another module gets its turn. In a run, the paths that
  // git ls-files lists in each other folder of the run follow, each from the top of its
  // folder, so that the globs of a role note match them as they match those of the working
  // folder. A folder that does not exist, or that is no checkout of its own, adds no path. git
  // runs as lib/git.cjs runs it, with env without its GIT_ variables. Any other failure of git
  // throws Missing with FIX.
  return function trackedFiles(cwd, env, plugin) {
    const files = listed(cwd, env);
    if (files === null) return null;
    const folders = otherFolders(env, plugin);
    if (folders.length === 0) return files;
    const top = git.top(lib.Missing, cwd, env);
    for (const folder of folders) {
      const where = path.resolve(top, folder);
      if (ownTop(where, env)) files.push(...(listed(where, env) || []));
    }
    return files;
  };
};
