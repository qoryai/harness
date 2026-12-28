// revert-attempt: the revert of an attempt that ended, as one commit whose tree is the tree of the
// commit of --base, the full id of the commit where the work branch was cut. The commit
// has HEAD as its only parent, and no history is rewritten, so a push needs no force. The
// checkout must be clean, since the revert replaces every tracked file. The call moves HEAD to the
// new commit and makes the index and the files the same, so that nothing is left uncommitted. It
// checks no ancestry of that base: a checkout with it at depth one has no history to check it
// against.
// It stops when the checkout already has a path that the base adds, whatever the case or the
// normalisation rules of the file system, because the reset would overwrite it.
// It stops at a submodule that differs between HEAD and the base, at a tracked path under .qory
// that has a change in the checkout, and during a rebase. When HEAD has the tree of the base, it
// makes no commit and exits 0.
// With --inputs in place of --base, the call is that of a run, and the base is the commit of
// qory.branch_base in the inputs.json of the run. It reverts only when an attempt of the fast
// track is due for a revert: the run is on another track, the build ledger of the artifact
// folder, as resume wrote it, has a step of the fast track, and no step revert counts as done
// after the newest one. A failed revert counts for nothing, and so does a done one that made a
// commit while HEAD is still at the base of its row, because qory did not push that commit: the
// next run reverts again. Else the call makes no commit and exits 0, so that no built change is
// lost. With --due after the path, the call prints whether a revert is due, and changes
// nothing: the session runs it before it begins the ledger step of the commit. Without
// qory.branch_base, which qory leaves out when it cannot compute it, the call makes no commit
// and exits 1: a member decides.
// With --folder <name> after the path, the call reverts the folder of that name in
// qory.change_requests of inputs.json, in its checkout below the working folder
// (namedFolder of lib/start.cjs). Whether a revert is due reads the newest step of the fast
// track in any folder, and the steps revert of that folder only: a row with no folder is of
// the working folder. Such a folder, and the working folder when it is the folder of the
// source, goes back to the base of the first row of the attempt in it (attemptBase of
// lib/feedback.cjs), not to branch_base, which would take back the commits of the change
// request. A folder with no row of the attempt, or whose HEAD is that base, stays as it is. The
// call refuses a base from the build ledger that is not an ancestor of HEAD.
// shortcut: a revert across a submodule stops, replace it when a run needs submodules.
// shortcut: a clean filter can hide a change from status, replace it when a run uses filters.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('../lib/git.cjs');
const secrets = require('../lib/secrets.cjs');
const { FOLDER_NAME } = require('../lib/start.cjs');

// The author and committer of the commit, as the commit of freeze.
const AUTHOR = { name: 'qory', email: 'qory@localhost' };
const SLASH = Buffer.from('/');
const USAGE = 'Give revert-attempt --base <full commit id>, or --inputs <path> [--folder <name>] ' +
  '[--due].';
// The id of the ledger step of the revert, as IDS of types/build-ledger.cjs has it.
const STEP = 'revert';

module.exports = (lib) => {
  const { Missing, plural, quote } = lib;
  const starts = require('../lib/start.cjs')(lib);

  // given returns { base } or { inputs, folder, ask } of the arguments, or null for wrong ones.
  // folder is the name of --folder, undefined without it, and ask is true with --due.
  function given(flag, rest) {
    if (flag === '--base' && rest.length === 1 && git.COMMIT.test(rest[0])) {
      return { base: rest[0] };
    }
    const plain = typeof rest[0] === 'string' && rest[0] !== '' && !rest[0].startsWith('-');
    const named = rest[1] === '--folder';
    if (named && !FOLDER_NAME.test(rest[2] || '')) return null;
    const more = rest.slice(named ? 3 : 1);
    const ask = more.length === 1 && more[0] === '--due';
    return flag === '--inputs' && plain && (!more.length || ask)
      ? { inputs: rest[0], folder: named ? rest[2] : undefined, ask } : null;
  }

  // ownBase reports whether the folder name of start goes back to where the attempt began in
  // it: a folder other than the working folder, or the working folder as the source's folder.
  const ownBase = (start, name) => name !== '.' || start.source === true;

  // notDue returns { reason } with why no attempt is due for a revert in the run of start, or
  // { base } when one is: the run is on a track other than that of short-path.json, the build
  // ledger has a step of that track, no step revert of the folder name counts after the newest
  // one, as revertCounts of lib/feedback.cjs reads it with HEAD of the checkout at cwd, and, for
  // a folder of ownBase, the attempt has a row there, whose base is base, and HEAD is not at it:
  // a step that ended before it committed there, such as one stopped by a crash, keeps that
  // folder's head in folder_bases.
  function notDue(io, start, cwd, name) {
    if (start.track === lib.TRACK_LISTS.track) {
      return { reason: `the run is on the ${lib.trackName(lib.TRACK_LISTS.track)}` };
    }
    const ledger = lib.readLedger(lib.artifactFolder(io));
    const steps = ledger ? ledger.steps : [];
    const newest = steps.findLastIndex((row) => row.id === lib.TRACK_STEP);
    if (newest < 0) return { reason: `the build ledger has no step ${lib.TRACK_STEP}` };
    const head = git.head(cwd, io.env);
    const mine = (row) => (typeof row.folder === 'string' ? row.folder : '.') === name;
    if (steps.slice(newest + 1).some((row) => mine(row) && lib.revertCounts(row, head))) {
      return { reason: `the step ${STEP} is done after the newest step ${lib.TRACK_STEP} of ` +
        'the build ledger' };
    }
    if (!ownBase(start, name)) return {};
    const base = lib.attemptBase(steps, name, head, lib.TRACK_STEP);
    const where = name === '.' ? 'the working folder' : name;
    if (!base) return { reason: `the attempt has no step in ${where}` };
    return base === head ? { reason: `${where} is where the attempt began` } : { base };
  }

  // baseOfRun returns { base, cwd, began }, the commit of qory.branch_base in the inputs.json of
  // the run, of the entry of folder with --folder, or with began, the commit where the attempt
  // began in the folder by the build ledger, and the folder of its checkout, or { exit } after
  // the line of a call that reverts nothing: 0 when no revert is due, or after the answer of
  // --due, and 1 when inputs.json has no such branch_base.
  function baseOfRun(io, { inputs, folder, ask }) {
    const place = starts.namedFolder(io, inputs, folder, 'revert-attempt');
    const start = starts.readStart(io.cwd, inputs, io.env, undefined, undefined, place.folder);
    const { reason, base } = notDue(io, start, place.cwd, place.name);
    if (reason) {
      io.print([], `Nothing to revert: ${reason}.`);
      return { exit: 0 };
    }
    if (ask) {
      io.print([], `Revert the attempt: the build ledger has a step ${lib.TRACK_STEP} with no ` +
        `done step ${STEP} after it.`);
      return { exit: 0 };
    }
    if (base) return { base, cwd: place.cwd, began: true };
    if (!start.branchBase) {
      io.print(['Report to a member: the run does not have the commit where the work branch ' +
        'was cut.\ninputs.json has no qory.branch_base, so the tree to restore is unknown.'],
      'Reverted nothing.');
      return { exit: 1 };
    }
    return { base: start.branchBase.commit, cwd: place.cwd };
  }

  // cut returns the parts of bytes, split at each byte of the value.
  function cut(bytes, value) {
    const parts = [];
    let from = 0;
    for (let at = bytes.indexOf(value, from); at !== -1; at = bytes.indexOf(value, from)) {
      parts.push(bytes.subarray(from, at));
      from = at + 1;
    }
    if (from < bytes.length) parts.push(bytes.subarray(from));
    return parts;
  }

  // differing returns each path that HEAD and the commit have different, as { old, now, status,
  // path, parts }: the modes of the two sides, the status letter of git, the path and its parts,
  // all as bytes, since a name need not be UTF-8.
  function differing(io, top, head, commit) {
    const out = cut(git.ok(Missing, top, ['diff-tree', '-r', '--no-renames',
      '--ignore-submodules=none', '-z', head, commit], 'Run revert-attempt again',
    { env: io.env, raw: true }), 0);
    const found = [];
    for (let at = 0; at + 1 < out.length; at += 2) {
      const [old, now, , , status] = out[at].toString('latin1').slice(1).split(' ');
      found.push({ old, now, status, path: out[at + 1], parts: cut(out[at + 1], 0x2f) });
    }
    return found;
  }

  // overwritten returns each path that the commit adds, where the checkout already has a file, a
  // link or a folder with an untracked or ignored entry, under a name that the file system treats
  // as that path, or a parent of it that is no folder or is a nested repository, and a path that
  // cannot be read. A lookup on the file system finds what exists, not a comparison of spellings:
  // it may fold case or normalise names. The checkout is clean, so what exists there and that HEAD
  // lacks is not tracked, unless reset removes it: a tracked file that the commit lacks, found by
  // its device and inode.
  function overwritten(top, changes) {
    const added = changes.filter((one) => one.status === 'A');
    if (!added.length) return [];
    const abs = (parts) => Buffer.concat([Buffer.from(top),
      ...parts.flatMap((one) => [SLASH, one])]);
    const look = (parts) => {
      try {
        return fs.lstatSync(abs(parts), { bigint: true });
      } catch (error) {
        // A name over the limit of the file system cannot exist there, so nothing is in the way.
        if (error.code === 'ENOENT' || error.code === 'ENAMETOOLONG') return null;
        throw error;
      }
    };
    const id = (stat) => `${stat.dev}:${stat.ino}`;
    const tracked = new Set(changes.filter((one) => one.status === 'D')
      .map((one) => look(one.parts)).filter(Boolean).map(id));
    const holds = (parts) => fs.readdirSync(abs(parts), { encoding: 'buffer' }).some((name) => {
      const stat = look([...parts, name]);
      // No stat: the name is too long to look up, so the check cannot find out what is there.
      if (!stat) return true;
      return stat.isDirectory() ? holds([...parts, name]) : !tracked.has(id(stat));
    });
    const taken = (parts) => {
      for (let at = 1; at < parts.length; at += 1) {
        const stat = look(parts.slice(0, at));
        if (!stat) return false;
        if (!stat.isDirectory()) return !tracked.has(id(stat));
        if (look([...parts.slice(0, at), Buffer.from('.git')])) return true;
      }
      const stat = look(parts);
      if (!stat) return false;
      return stat.isDirectory() ? holds(parts) : !tracked.has(id(stat));
    };
    return added.filter((one) => {
      try {
        return taken(one.parts);
      } catch (error) {
        // A folder that no one may read or search cannot be checked, so it counts as taken.
        if (error.code === 'EACCES' || error.code === 'EPERM') return true;
        throw error;
      }
    }).map((one) => one.path.toString());
  }

  // uncommitted throws the finding of a change that reset would lose, for the paths of the change.
  function uncommitted(io, paths) {
    const values = secrets.secretValues(io.env);
    throw new Missing('Commit or undo each change, then run revert-attempt again.',
      [`The checkout has ${plural(paths.length, 'changed path')}, such as ` +
        `${quote(secrets.shown(paths[0], values))}.`]);
  }

  function run(io, flag, rest) {
    const from = given(flag, rest);
    const { base, exit, cwd = io.cwd, began } = from.base ? from : baseOfRun(io, from);
    if (exit !== undefined) return exit;
    const work = git.checkout(Missing, { ...io, cwd }, lib.runId);
    if (work.excluded) throw new Missing(work.excluded);
    // A commit during a rebase would land on the detached HEAD of the rebase.
    for (const state of ['rebase-merge', 'rebase-apply']) {
      const folder = git.ok(Missing, work.top, ['rev-parse', '--git-path', state],
        'Run revert-attempt again', { env: io.env }).trim();
      if (fs.existsSync(path.resolve(work.top, folder))) {
        throw new Missing('End the rebase with git rebase --continue or --abort, then run again.',
          [`The git folder has ${state}, so the rebase is not done.`]);
      }
    }
    if (work.changed.length || work.qory.length) uncommitted(io, [...work.changed, ...work.qory]);
    if (!work.commit) {
      throw new Missing('Commit once on this branch, then run revert-attempt again.',
        ['HEAD has no commit, so there is no history to add the revert to.']);
    }
    const fix = 'Run revert-attempt again';
    const commit = git.resolve(work.top, io.env, base);
    const ledger = `${quote(base)}, where the attempt began by the build ledger,`;
    if (!commit && began) {
      throw new Missing('Report to a member: the checkout lacks the commit where the attempt ' +
        'began.', [`${ledger} is no commit of this checkout.`]);
    }
    // A revert to a commit of another branch would take the branch's own commits back too.
    if (began && git.git(work.top, ['merge-base', '--is-ancestor', commit, work.commit],
      { env: io.env }).status !== 0) {
      throw new Missing('Report to a member: the attempt did not begin on this branch.',
        [`${ledger} is no ancestor of HEAD.`]);
    }
    if (!commit && !from.base) {
      throw new Missing('Report to a member: the checkout lacks the commit where the work ' +
        'branch was cut.', [`${quote(base)}, the commit of qory.branch_base in inputs.json, is ` +
        'no commit of this checkout.']);
    }
    if (!commit) {
      throw new Missing('Give --base a commit of this checkout, then run revert-attempt again.',
        [`${quote(base)} is no commit of this checkout.`]);
    }
    const tree = git.ok(Missing, work.top, ['rev-parse', `${commit}^{tree}`], fix,
      { env: io.env }).trim();
    const now = git.ok(Missing, work.top, ['rev-parse', `${work.commit}^{tree}`], fix,
      { env: io.env }).trim();
    // After the checks of the checkout, so that a change in it is never taken for a done revert:
    // a rerun after a crash finds a clean checkout with the tree of the base, and goes on.
    if (tree === now) {
      io.print([], `Nothing to revert: HEAD has the tree of ${commit.slice(0, 12)} already.`);
      return 0;
    }
    const changes = differing(io, work.top, work.commit, commit);
    const modules = changes.filter((one) => one.old === '160000' || one.now === '160000');
    if (modules.length) {
      const values = secrets.secretValues(io.env);
      throw new Missing('Report to a member: the revert cannot cross a submodule.',
        [`${quote(secrets.shown(modules[0].path.toString(), values))} is a submodule in HEAD or ` +
          'in the base.']);
    }
    const lost = overwritten(work.top, changes);
    if (lost.length) {
      const values = secrets.secretValues(io.env);
      throw new Missing('Take each untracked or ignored file that the base has out of the ' +
        'checkout, then run again.',
        [`The revert would overwrite ${plural(lost.length, 'untracked or ignored path')}, such ` +
          `as ${quote(secrets.shown(lost[0], values))}.`]);
    }
    // Also for the reflog entry of reset, so that no call needs a git identity.
    const who = {
      GIT_AUTHOR_NAME: AUTHOR.name, GIT_AUTHOR_EMAIL: AUTHOR.email,
      GIT_COMMITTER_NAME: AUTHOR.name, GIT_COMMITTER_EMAIL: AUTHOR.email,
    };
    const message = `Revert the attempt to commit ${commit.slice(0, 12)}\n\n` +
      `The tree is the tree of this commit:\n${commit}\n`;
    const made = git.ok(Missing, work.top, ['commit-tree', tree, '-p', work.commit, '-F', '-'],
      fix, { env: io.env, input: message, set: who }).trim();
    // reset --hard moves HEAD, the index and the files together, and removes each tracked file
    // that the tree lacks. When it fails, HEAD stays and some files may already differ from it.
    git.ok(Missing, work.top, ['-c', 'submodule.recurse=false', 'reset', '-q', '--hard', made],
      'Run git status, then git reset --hard HEAD if the changes are only the revert\'s',
      { env: io.env, set: who });
    io.print([], `Reverted to the tree of ${commit.slice(0, 12)} in commit ${made}.`);
    return 0;
  }

  return {
    'revert-attempt': {
      usage: ['revert-attempt --base <commit> | --inputs <path> [--folder <name>] [--due]'],
      args: (io, flag, rest) => (given(flag, rest) ? null : USAGE),
      run: (io, flag, rest) => run(io, flag, rest),
    },
  };
};
