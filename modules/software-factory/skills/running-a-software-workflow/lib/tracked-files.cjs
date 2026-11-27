// The lister of the files of the working folder that the verb notes --tree of core reads
// through the registry: the files that git tracks there.
// shortcut: the list leaves out the folders of the destinations and of .qory/repositories,
// which git ls-files of the working folder does not list; add them when a start reads them.
// shortcut: a list over MAX_LIST of lib/git.cjs, 256 MiB or about 2.5 million paths, fails
// as any git fault does; read the list in parts when a working folder has more files.
'use strict';

const git = require('./git.cjs');

// The fix of a call of git ls-files that fails.
const FIX = 'Make git ls-files work in the working folder, then run notes again';

// trackedFiles returns the lister: for the working folder cwd, the paths of the files that
// git ls-files lists, each from cwd, or null when cwd is in no work tree of git or git does
// not start, so that the lister of another module gets its turn. git runs as lib/git.cjs runs
// it, with env without its GIT_ variables. Any other failure of git throws Missing with FIX.
module.exports = (lib) => function trackedFiles(cwd, env) {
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
};
