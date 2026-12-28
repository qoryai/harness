// The restore of the checkout around a run of the app: changes records each path that
// `git status` of the checkout top lists, and putBack puts each path that the app changed
// since then back as it was. Only the top checkout is put back: a folder, such as a further
// repository or a submodule in it, is left as it is and is not counted. lib/put-back.cjs reads
// changes too, for the files that a check changes.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const git = require('./git.cjs');

// The most paths that a line of putBack names.
const SHOWN = 5;
const FIX = 'Run the verb in the checkout of the work';

module.exports = (lib) => {
  const { Missing, cut, plainLine, plural } = lib;

  const under = (file, folder) => file === folder || file.startsWith(`${folder}/`);
  const content = (one) => Boolean(one) && (one.kind === 'file' || one.kind === 'link');

  // changes returns a Map from each path of `git status` of the checkout top, from the top, to
  // { code, kind, id, mode }: the two letters of the status; the kind of the path, file, link,
  // folder or none; the id of the content of a file, which write stores in the object store
  // of the checkout, or `link:<target>` for a link, else null; and the permission bits, or
  // null with no path. Paths under .qory and under the artifact folder root are left out, and
  // with root as the top, those under .film, where the pictures are.
  function changes(env, top, root, write) {
    const out = git.ok(Missing, top, ['status', '--porcelain=v1', '-z', '--untracked-files=all',
      '--no-renames', '--ignore-submodules=none'], FIX, { env });
    const inside = path.relative(fs.realpathSync(top), fs.realpathSync(root));
    const outside = inside.startsWith('..') || path.isAbsolute(inside);
    const kept = (file) => !under(file, '.qory') &&
      (outside || !under(file, inside === '' ? '.film' : inside));
    const found = new Map();
    const files = [];
    for (const entry of out.split('\0').filter((one) => one.length > 3)) {
      const file = entry.slice(3).replace(/\/$/, '');
      if (!kept(file)) continue;
      const full = path.join(top, file);
      let stat = null;
      try {
        stat = fs.lstatSync(full);
      } catch {
        // No path: the kind is none.
      }
      let kind = 'none';
      if (stat) kind = stat.isFile() ? 'file' : stat.isSymbolicLink() ? 'link' : 'folder';
      found.set(file, { code: entry.slice(0, 2), kind,
        id: kind === 'link' ? `link:${fs.readlinkSync(full)}` : null,
        mode: stat ? stat.mode & 0o777 : null });
      if (kind === 'file') files.push(file);
    }
    if (files.length) {
      const ids = git.ok(Missing, top, ['hash-object', ...(write ? ['-w'] : []), '--no-filters',
        '--', ...files], FIX, { env }).trim().split('\n');
      files.forEach((file, at) => { found.get(file).id = ids[at]; });
    }
    return found;
  }

  // place writes one, what changes returned for file, at its path: its content and its
  // permission bits, or nothing for no path.
  function place(env, top, file, one) {
    const full = path.join(top, file);
    if (one.kind === 'link') {
      fs.symlinkSync(one.id.slice('link:'.length), full);
    } else if (one.kind === 'file') {
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, git.ok(Missing, top, ['cat-file', 'blob', one.id], FIX,
        { env, raw: true }));
      fs.chmodSync(full, one.mode);
    }
  }

  // restore puts file back as was, from before the run, with now, its state after the run. A
  // path with no change before gets the entry of the index when git tracks it, and goes when
  // it is new. When the write of was fails after the path went, now is written back.
  function restore(env, top, file, was, now) {
    const full = path.join(top, file);
    if (!was) {
      if (now.code === '??') fs.rmSync(full, { force: true });
      else git.ok(Missing, top, ['checkout', '--', file], FIX, { env });
      return;
    }
    fs.rmSync(full, { force: true });
    try {
      place(env, top, file, was);
    } catch (error) {
      try {
        fs.rmSync(full, { force: true });
        if (content(now)) place(env, top, file, now);
      } catch {
        // The first error says that the path is not restored.
      }
      throw error;
    }
  }

  // list returns the first SHOWN paths of files, each in double quotes and cut to 60
  // characters.
  const list = (files) => files.slice(0, SHOWN).map((one) => `"${cut(plainLine(one), 58)}"`)
    .join(', ') + (files.length > SHOWN ? ', ...' : '');

  const sign = (one) => (one ? `${one.kind} ${one.id} ${one.mode}` : 'clean');

  // moved returns the paths that differ between before and after, two results of changes, in
  // order. A folder on both sides, with no file or link, is left out.
  const moved = (before, after) => [...new Set([...before.keys(), ...after.keys()])].sort()
    .filter((file) => {
      const was = before.get(file);
      const now = after.get(file);
      if (!content(was) && !content(now) &&
        [was, now].some((one) => one && one.kind === 'folder')) return false;
      return sign(was) !== sign(now);
    });

  // putBack puts each path of the checkout top that the app changed since before, what
  // changes returned before the run, back as it was. Each .gitignore goes first, as git lists
  // the other paths by it: with the .gitignore of the app, an ignored file from before the run
  // would look new and go, and a new file that the app ignores would stay. With a .gitignore
  // that it cannot restore, it leaves the other paths as they are. Else each path is restored
  // apart, and a failure goes on with the rest. A folder on both sides, with no file or link,
  // is left as it is. It throws nothing, and returns the lines "Restored <n> paths that the
  // app changed: <paths>." and "Could not restore: <paths>.", joined, or null with no changed
  // path.
  function putBack(env, top, root, before) {
    const done = [];
    const failed = [];
    const put = (files, after) => {
      for (const file of files) {
        try {
          restore(env, top, file, before.get(file), after.get(file));
          done.push(file);
        } catch {
          failed.push(file);
        }
      }
    };
    try {
      // One restored .gitignore can show another one. An ignored file is not stored here.
      while (!failed.length) {
        const after = changes(env, top, root, false);
        const rules = moved(before, after).filter((file) =>
          path.basename(file) === '.gitignore' && !done.includes(file));
        if (!rules.length) break;
        const files = rules.filter((file) => (after.get(file) || {}).kind === 'file');
        if (files.length) {
          git.ok(Missing, top, ['hash-object', '-w', '--no-filters', '--', ...files], FIX,
            { env });
        }
        put(rules, after);
      }
      const after = changes(env, top, root, !failed.length);
      const rest = moved(before, after).filter((file) => ![...done, ...failed].includes(file));
      if (failed.length) failed.push(...rest);
      else put(rest, after);
    } catch (error) {
      return 'Could not restore the files that the app changed: ' +
        `${cut(plainLine(String(error.message).split('\n')[0]), 80)}`;
    }
    done.sort();
    const lines = [
      ...(done.length ? [`Restored ${plural(done.length, 'path')} that the app changed: ` +
        `${list(done)}.`] : []),
      ...(failed.length ? [`Could not restore: ${list(failed)}.`] : []),
    ];
    return lines.length ? lines.join('\n') : null;
  }

  return { changes, putBack };
};
