// diff: the one diff of a change that every reviewer reads, from a commit that the caller
// gives to the frozen HEAD, new files included and .qory left out. A session has no start
// commit to read, so --from is required. With --uncommitted, the diff of the working folder
// ends at the checkout as it is, with the changes that no commit has: the check review of
// write-acceptance-checks runs before freeze commits the checks. diff writes the file again
// from git at each call, so an edit of the file lasts only until the next call.
// With --folder <name>, diff reads the folder of that name in qory.change_requests of
// inputs.json, .qory/change-requests/<name>, a checkout of the run other than the working
// folder, and writes its diff to a file whose name starts with the name. The paths in that diff
// are of that folder.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const git = require('../lib/git.cjs');
const secrets = require('../lib/secrets.cjs');
const { FOLDER_NAME } = require('../lib/start.cjs');

module.exports = (lib) => {
  const { Missing, artifactFolder, plural, quote } = lib;
  const starts = require('../lib/start.cjs')(lib);

  function args(io, flag, rest) {
    const uncommitted = rest.length === 2 && rest[1] === '--uncommitted';
    if (flag !== '--from' || !(rest.length === 1 || uncommitted || rest.length === 3) ||
      !git.COMMIT.test(rest[0])) {
      return 'Give diff --from with the full id of the commit that the change starts from.';
    }
    if (rest.length === 3 && (rest[1] !== '--folder' || !FOLDER_NAME.test(rest[2]))) {
      return 'Give --folder after --from <commit>, with the name of a folder of the run.';
    }
    return null;
  }

  // checkoutOf returns the checkout of the folder name of the run, as homeFolders lists it, or
  // of the working folder when name is undefined.
  function checkoutOf(io, name) {
    if (name === undefined) return git.checkout(Missing, io, lib.runId);
    const found = starts.homeFolders(io, 'diff').find((one) => one.name === name);
    if (!found) {
      throw new Missing('Give --folder the name of a folder of the run, then run diff again.',
        [`qory.change_requests in inputs.json lists no folder ${name}.`]);
    }
    const top = starts.folderTop(io, git.top(Missing, io.cwd, io.env), found.folder);
    return git.checkout(Missing, { ...io, cwd: top }, lib.runId);
  }

  function run(io, flag, [given, second, name]) {
    const uncommitted = second === '--uncommitted';
    const work = checkoutOf(io, name);
    // An untracked result file of a check is no change. Without a pulled plan, every path is.
    // The result files of the plan are of the working folder.
    let changed = work.changed;
    try {
      if (name === undefined) changed = lib.changesOf(work, lib.readPlan(io));
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
    }
    if (work.excluded) {
      io.print([work.excluded], 'Wrote no diff.');
      return 1;
    }
    if (changed.length && !uncommitted) {
      const values = secrets.secretValues(io.env);
      io.print(['Freeze the step first, then run diff again.\nThe checkout has ' +
        `${plural(changed.length, 'changed path')}, such as ` +
        `${quote(secrets.shown(changed[0], values))}.`], 'Wrote no diff.');
      return 1;
    }
    const from = git.resolve(work.top, io.env, given);
    if (!from || !work.commit) {
      throw new Missing('Give diff --from a commit of this checkout, then run diff again.',
        [`${quote(given)} is none, or the checkout has no commit.`]);
    }
    const fix = 'Run diff again';
    // The tree of the checkout as it is, written through an index file in a new folder, so
    // that the index of the checkout stays as it is.
    let to = work.commit;
    if (uncommitted) {
      const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'qory-diff-'));
      try {
        to = git.stagedTree(Missing, work.top, io.env, work.commit, changed, work.ignores,
          path.join(temporary, 'index'), fix);
      } finally {
        fs.rmSync(temporary, { recursive: true, force: true });
      }
    }
    const range = ['--ignore-submodules=none', from, to, '--', '.', ':(exclude).qory'];
    const options = { env: io.env, magic: true };
    const bytes = git.ok(Missing, work.top, ['diff', '--no-color', '--no-ext-diff',
      '--no-textconv', '--binary', '--full-index', ...range], fix, { ...options, raw: true });
    const stat = git.ok(Missing, work.top, ['diff', '--shortstat', ...range], fix, options).trim();
    const folder = path.join(artifactFolder(io), '.reports', 'diff');
    const end = uncommitted ? 'uncommitted' : work.commit.slice(0, 12);
    const file = path.join(folder, `${name === undefined ? '' : `${name}-`}` +
      `${from.slice(0, 12)}..${end}.diff`);
    // The file is written in a new folder of a random name, then renamed over the old one, so
    // that a link planted at a known name cannot point the write elsewhere.
    let temporary = null;
    try {
      fs.mkdirSync(folder, { recursive: true });
      temporary = fs.mkdtempSync(path.join(folder, '.diff-'));
      fs.writeFileSync(path.join(temporary, 'diff'), bytes, { flag: 'wx' });
      fs.renameSync(path.join(temporary, 'diff'), file);
    } catch {
      throw new Missing(`Make the artifact folder writable.\n${file} cannot be written.`);
    } finally {
      if (temporary) fs.rmSync(temporary, { recursive: true, force: true });
    }
    // The path is relative to the working folder, so that a long artifact folder does not push
    // it past the length at which the line is cut. The counts come on the line before it.
    const shown = path.relative(io.cwd, file);
    io.print([`The change ${name === undefined ? '' : `in ${name} `}from ` +
      `${from.slice(0, 12)} to ${uncommitted ? 'the working folder' : end}: ` +
      `${stat || 'no file changed'}.`], `Read ${shown.startsWith('..') ? file : shown}.`);
    return 0;
  }

  return {
    diff: {
      usage: ['diff --from <commit> [--folder <name> | --uncommitted]'],
      args: (io, flag, rest) => args(io, flag, rest),
      run: (io, flag, rest) => run(io, flag, rest),
    },
  };
};
