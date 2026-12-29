// paths: the git commands whose exit other than 0 is a result, run for a session, so that the
// session's call exits 0 with that result. conflicts prints the files that conflict in a
// merge of the base, as git merge-tree lists them, which exits with 1 when a file conflicts.
// touched prints those and each other file that both sides changed since their merge base.
// markers prints each line of a conflict marker in the files, as git grep finds them, which
// exits with 1 when it finds none. restore stages each path and restores it from a commit,
// as git add and git restore do, and leaves a path for which git add exits with 128, since
// the checkout and its index lack it. Each prints a last line that counts what it found, and
// exits 0. When git gives no result, it exits 3 with git's error line.
'use strict';

const path = require('node:path');

const git = require('../lib/git.cjs');

// MARKER is the pattern of a line of a conflict marker, as git grep -E reads it.
const MARKER = '^(<<<<<<<|>>>>>>>)( |$)';

module.exports = (lib) => {
  const { Missing, plural } = lib;

  // FORMS gives the check of the arguments of each form.
  const FORMS = {
    conflicts: (rest) => rest.length === 2 && git.COMMIT.test(rest[1]),
    touched: (rest) => rest.length === 2 && git.COMMIT.test(rest[1]),
    markers: (rest) => rest.length >= 2,
    restore: (rest) => rest.length >= 3 && git.COMMIT.test(rest[1]),
  };

  function args(io, form, rest) {
    if (!Object.hasOwn(FORMS, form || '') || !FORMS[form](rest)) {
      return 'Give paths conflicts or touched <checkout> <merge start>, paths markers ' +
        '<checkout> <file>..., or paths restore <checkout> <base> <path>..., with full ' +
        'commit ids.';
    }
    return null;
  }

  // ran runs git in cwd for form and returns its output, or throws Missing with git's error
  // line when git exits with a status that results does not list.
  function ran(cwd, env, form, gitArgs, results) {
    const got = git.git(cwd, gitArgs, { env });
    if (got.error || !results.includes(got.status)) {
      const why = got.error ? got.error.message
        : String(got.stderr || '').split('\n').find((line) => line.trim()) || `exit ${got.status}`;
      const name = gitArgs.find((arg, at) => !arg.startsWith('-') && gitArgs[at - 1] !== '-c');
      throw new Missing(`Run paths ${form} again in the checkout of the work.\n` +
        `git ${name} failed: ${why.slice(0, 80)}`);
    }
    return got.stdout;
  }

  function run(io, form, rest) {
    if (form === 'conflicts' || form === 'touched') {
      const [checkout, start] = rest;
      const at = (gitArgs, results = [0]) => ran(path.resolve(io.cwd, checkout), io.env, form,
        gitArgs, results);
      const sides = [`${start}^1`, `${start}^2`];
      const files = at(['-c', `attr.tree=${sides[0]}`, 'merge-tree', '--write-tree',
        '--name-only', '--no-messages', '-z', ...sides], [0, 1])
        .split('\0').slice(1).filter(Boolean);
      if (form === 'touched') {
        const fork = at(['merge-base', ...sides]).trim();
        const [ours, theirs] = sides.map((side) => at(['diff', '--name-only', '-z',
          '--no-renames', fork, side, '--']).split('\0').filter(Boolean));
        files.push(...ours.filter((file) => theirs.includes(file) && !files.includes(file) &&
          !git.isQory(file)));
      }
      io.out.write(files.map((file) => `${file}\n`).join(''));
      const [one, more] = form === 'touched' ? ['is touched', 'are touched']
        : ['conflicts', 'conflict'];
      io.print([], files.length === 1 ? `1 file ${one}.`
        : `${files.length || 'No'} files ${more}.`);
      return 0;
    }
    if (form === 'markers') {
      const [checkout, ...files] = rest;
      const out = ran(path.resolve(io.cwd, checkout), io.env, form,
        ['grep', '-nE', MARKER, '--', ...files], [0, 1]);
      const lines = out.split('\n').filter(Boolean);
      io.out.write(lines.map((line) => `${line}\n`).join(''));
      io.print([], lines.length ? `${plural(lines.length, 'line')} with a conflict marker.`
        : 'No conflict marker.');
      return 0;
    }
    const [checkout, base, ...paths] = rest;
    const top = git.top(Missing, path.resolve(io.cwd, checkout), io.env);
    const left = [];
    for (const one of paths) {
      if (git.git(top, ['add', '--', one], { env: io.env }).status === 128) {
        left.push(`Left ${one}: the checkout has no such path.`);
        continue;
      }
      git.ok(Missing, top, ['restore', '-s', base, '-SW', '--', one],
        `Restore ${one} from ${base.slice(0, 12)} by hand`, { env: io.env });
    }
    io.print(left, `Restored ${plural(paths.length - left.length, 'path')}.`);
    return 0;
  }

  return {
    paths: {
      usage: ['paths conflicts <checkout> <merge start>',
        'paths touched <checkout> <merge start>', 'paths markers <checkout> <file>...',
        'paths restore <checkout> <base> <path>...'],
      args,
      run,
    },
  };
};
