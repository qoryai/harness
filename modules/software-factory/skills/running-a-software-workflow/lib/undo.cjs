// The reverse of merged commits, for the verb undo: it finds the commits, fetches the older
// history that a shallow checkout lacks, computes the reverse with git merge-tree, and writes
// it into the files of the checkout.
// Each git call runs in a new bare folder, the space, not in the checkout: the space has an
// empty config, no hooks, and reads the objects of the checkout as an alternate store. So no
// program that .git/config, .git/info/attributes or a .gitattributes file names starts: a merge
// or diff driver, a filter, a hook, the file system monitor, a credential helper or an ssh
// command. The calls in the checkout only find its top, its git folder and its HEAD. The files
// are read and written here, not by git, so no filter runs for them either.
// A reverse that git in the checkout would merge or write in another way does not apply:
// blocked lists those files.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const extensions = require('./repository-settings.cjs');
const git = require('./git.cjs');
const { FOLDER_NAME } = require('./start.cjs');

// The folder where qory destination clone puts each clone, as <system>/<path> (qory
// docs/run-work-item.md, "Clone a destination").
const CLONES = '/tmp/qory-destinations';

// The commits of one fetch and the most that a call fetches, counted in generations, as qory
// fetches the history of a branch (qory internal/preparation/history.go).
const STEP = 100;
const MOST = 2000;

// The author and committer of the commits of the space, which no one sees.
const WHO = { GIT_AUTHOR_NAME: 'qory', GIT_AUTHOR_EMAIL: 'qory@localhost',
  GIT_COMMITTER_NAME: 'qory', GIT_COMMITTER_EMAIL: 'qory@localhost' };

const NONE = '000000';
const LINK = '120000';
const MODULE = '160000';
const AGAIN = 'Run undo again';

// The attributes that change what git writes into the working folder, or how it merges.
const ATTRIBUTES = ['filter', 'ident', 'eol', 'working-tree-encoding', 'merge'];

// above returns each folder above file, a path in git, the top one first.
const above = (file) => file.split('/').slice(0, -1)
  .map((_, at, parts) => parts.slice(0, at + 1).join('/'));

// foldCase returns text as a disk that ignores case compares names: a copy of foldCase of core's
// hooks/reports-guard.cjs, because a skill loads no file of another module. A test compares both.
const ONCE = (one) => one.toUpperCase().toLowerCase();
const foldCase = (text) => (/^[\x00-\x7f]*$/.test(text) ? text.toLowerCase()
  : Array.from(text.normalize('NFD'), (one) => (one === '\u0131' ? one : ONCE(ONCE(one))))
    .join('').normalize('NFD'));

// folded returns the path file as the loosest disk reads it: in one case, in one Unicode form and
// without the characters that show nothing, which HFS+ skips in a name. Two paths of git with one
// folded form can be one file or one folder on a disk.
const folded = (file) => foldCase(file.replace(/\p{Default_Ignorable_Code_Point}/gu, ''));

// realAbove reports whether each folder above file in top that exists is a real folder, not a link
// or a file.
const realAbove = (top, file) => above(file).every((one) => {
  const stat = fs.lstatSync(path.join(top, one), { throwIfNoEntry: false });
  return !stat || stat.isDirectory();
});

module.exports = (lib) => {
  const { Missing } = lib;
  const starts = require('./start.cjs')(lib);

  // place returns { top, address } for folder, the value of --folder: the checkout, and a
  // function that returns the https address of its repository, or throws Missing. folder is
  // undefined for the working folder, the name of a folder of the run, or the path of a clone of
  // qory destination clone. The address comes from inputs.json of the harness home, which qory
  // wrote: from the target for the working folder, from the target or destination of the same
  // collection for a change request, and from the destination of a clone. Without one there,
  // origin of the checkout counts, only as plain https to a host of these places.
  function place(io, folder) {
    const got = starts.homeData(io, 'undo') || {};
    const targets = [got.target, ...(Array.isArray(got.destinations) ? got.destinations : [])
      .map((one) => one && one.target)].filter((one) => extensions.isMap(one) &&
      extensions.isMap(one.address) && typeof one.address.system === 'string' &&
      typeof one.address.path === 'string');
    const url = (one) => `https://${one.address.system}/${one.address.path}.git`;
    let found;
    let top;
    if (folder !== undefined && !FOLDER_NAME.test(folder)) {
      const root = io.clones || CLONES;
      const rel = (one) => `${one.address.system}/${one.address.path}`;
      found = targets.find((one) => git.ADDRESS.test(url(one)) &&
        path.join(root, rel(one)) === path.resolve(folder));
      if (!found || !fs.existsSync(folder)) {
        throw new Missing('Give --folder the name of a folder of the run, or the folder that ' +
          'qory destination clone printed.');
      }
      top = starts.folderTop(io, fs.realpathSync(root), rel(found));
    } else {
      const { cwd, folder: at } = starts.homeFolder(io, folder || '.', 'undo');
      top = git.top(Missing, cwd, io.env);
      const requests = extensions.isMap(got.qory) && Array.isArray(got.qory.change_requests)
        ? got.qory.change_requests : [];
      const entry = requests.find((one) => extensions.isMap(one) && one.folder === at);
      found = at === '.' ? targets.find((one) => one === got.target)
        : targets.find((one) => entry && one.collection === entry.collection);
    }
    const address = () => {
      if (found && git.ADDRESS.test(url(found))) return url(found);
      const ran = git.git(top, ['config', '--local', '--get', 'remote.origin.url'],
        { env: io.env });
      const origin = found || ran.status !== 0 ? '' : ran.stdout.trim();
      const host = git.ADDRESS.exec(origin);
      if (host && targets.some((one) => one.address.system === host[1])) return origin;
      throw new Missing('Take the Standard track: the older commits cannot be fetched.',
        ['The inputs of the run have no https address for this repository.']);
    };
    return { top, address };
  }

  // within calls work with the space of the checkout of folder, and removes the space after it.
  function within(io, folder, work) {
    const { top, address } = place(io, folder);
    const head = git.head(top, io.env);
    if (!head) {
      throw new Missing('Give undo a checkout with commits.', ['HEAD has no commit.']);
    }
    const at = (args) => git.ok(Missing, top, ['rev-parse', ...args], AGAIN, { env: io.env })
      .trim();
    const objects = path.resolve(top, at(['--git-path', 'objects']));
    const shallow = path.resolve(top, at(['--git-path', 'shallow']));
    const index = path.resolve(top, at(['--git-path', 'index']));
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'qory-undo-')));
    try {
      const run = (args, options = {}) => git.git(dir, args,
        { env: io.env, ...options, set: { GIT_DIR: dir, ...WHO } });
      const ok = (args, options = {}) => git.ok(Missing, dir, args, AGAIN,
        { env: io.env, ...options, set: { GIT_DIR: dir, ...WHO } });
      git.ok(Missing, dir, ['init', '--quiet', '--bare', '--template=',
        `--object-format=${at(['--show-object-format'])}`, dir], AGAIN, { env: io.env });
      fs.writeFileSync(path.join(dir, 'objects/info/alternates'), `${objects}\n`);
      const mine = path.join(dir, 'shallow');
      if (fs.existsSync(shallow)) fs.copyFileSync(shallow, mine);
      ok(['update-ref', 'refs/heads/start', head]);
      return work({ top, dir, head, run, ok, address, objects, shallow, mine, index,
        env: io.env });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  // ends returns the commits where the history of space ends because it is shallow, or [].
  const ends = (space) => (fs.existsSync(space.mine)
    ? fs.readFileSync(space.mine, 'utf8').split('\n').filter(Boolean) : []);

  // more fetches the next STEP generations of commits into the checkout of space, and returns
  // false when the history has no more. It writes .git/shallow after the objects, through the
  // lock file of git, so that a call that stops halfway leaves the checkout as it was.
  function more(space) {
    const ids = ends(space);
    if (!ids.length) return false;
    git.deepen(Missing, { dir: space.dir, objects: space.objects, address: space.address(), ids,
      by: STEP, env: space.env });
    const now = ends(space);
    if (now.join() === ids.join()) return false;
    const lock = `${space.shallow}.lock`;
    try {
      fs.writeFileSync(lock, now.map((id) => `${id}\n`).join(''), { flag: 'wx' });
    } catch {
      throw new Missing('End the other git command of this checkout, then run undo again.',
        ['.git/shallow.lock exists or cannot be written.']);
    }
    if (now.length) fs.renameSync(lock, space.shallow);
    else {
      fs.rmSync(space.shallow, { force: true });
      fs.rmSync(lock);
    }
    return true;
  }

  // search fetches history until done returns true, at most MOST generations, and returns how
  // many commits it searched, or null when done returned true.
  function search(space, done) {
    for (let had = 0; !done(); had += STEP) {
      if (had >= MOST) return MOST;
      if (!more(space)) return Number(space.ok(['rev-list', '--count', space.head]));
    }
    return null;
  }

  // find returns { rows, searched }: { id, date, title } of each commit of the history whose
  // message has text or, for text of 7 or more hexadecimal digits, whose id starts with it.
  function find(space, text) {
    const searched = search(space, () => false);
    const parts = space.ok(['log', '-z', '--format=%H%x00%cs%x00%s%x00%B', space.head, '--'],
      { maxBuffer: git.MAX_LIST }).split('\0');
    const id = /^[0-9a-f]{7,64}$/.test(text) ? text : null;
    const rows = [];
    for (let at = 0; at + 3 < parts.length; at += 4) {
      if (parts[at + 3].includes(text) || (id && parts[at].startsWith(id))) {
        rows.push({ id: parts[at], date: parts[at + 1], title: parts[at + 2] });
      }
    }
    return { rows, searched };
  }

  // missing returns { ids, searched } of the commits of ids that are not in the history of from()
  // with the commit before them, after it fetched history, or null when each one is. from
  // returns a commit, HEAD by default, and is read again after each fetch.
  function missing(space, ids, from = () => space.head) {
    const lacks = () => {
      const cut = new Set(ends(space));
      const base = from();
      return ids.filter((id) => cut.has(id) || !git.descends(space.dir, space.env, id, base));
    };
    const searched = search(space, () => !lacks().length);
    return searched === null ? null : { ids: lacks(), searched };
  }

  // startOf returns { from, since } for the change of the branch in the checkout of space, for
  // start, what readStart of lib/start.cjs returns for its folder. It throws Missing when
  // qory.start_commits does not list the checkout as one that the run changes, such as in a clone
  // of a destination (baseOf of lib/start.cjs). from returns the commit where the change starts,
  // and since is that commit when it is the start commit of the session, else null. As
  // the proof of the fast track, it takes branch_base, but the start commit for the folder of the
  // work item's source change request and with no branch_base. After a merge of the base, that is
  // the head of the merged base (baseCommit of lib/git.cjs), so what the merge brought is no
  // difference.
  function startOf(io, space, start) {
    const since = starts.baseOf(io, 'undo', { top: space.top, commit: space.head }, undefined,
      start);
    if (!since) {
      throw new Missing('Run undo with --inputs in a checkout that the run changes.',
        ['qory.start_commits in inputs.json lists no checkout.']);
    }
    return start.branchBase && !start.source
      ? { from: () => git.baseCommit(space.dir, space.env, start), since: null }
      : { from: () => since, since };
  }

  // compare returns the files, .qory left out, that differ between HEAD and the reverse of ids
  // made on the commit base, as { files }, or what reverse returns when it does not apply or
  // changes nothing.
  function compare(space, ids, base) {
    const made = reverse(space, ids, base);
    if (made.why || !made.changes.length) return made;
    const { changes, files } = changesOf(space, made.commit, space.head);
    return { ...made, files: [...changes.map((one) => one.file), ...files]
      .filter((file) => !git.isQory(file)) };
  }

  // reverse returns the undo of ids, commits that missing found, on the commit from: { changes,
  // commit }, with each change { file, old, now, oldId, newId } from from to commit, or { why,
  // files } when it does not apply. git merge-tree takes only commits before git 2.45, so each
  // tree becomes a commit of the space.
  function reverse(space, ids, from = space.head) {
    let rest = [...new Set(ids)];
    let commit = from;
    while (rest.length) {
      // The newest first: the commits that are no ancestor of another one.
      const newest = space.ok(['merge-base', '--independent', ...rest]).split('\n')
        .filter(Boolean);
      rest = rest.filter((id) => !newest.includes(id));
      for (const id of newest) {
        if (!git.parentsOf(space.dir, space.env, id).length) {
          return { why: 'the commit is the first of the repository', files: [] };
        }
        const ran = space.run(['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z',
          `--merge-base=${id}`, commit, `${id}^1`]);
        const [tree, ...files] = String(ran.stdout || '').split('\0').filter(Boolean);
        // The exit says whether the merge is clean: with a conflict, a tree comes too.
        if (ran.status === 1) return { why: 'newer changes touch the same lines', files };
        if (ran.status !== 0) {
          throw new Missing(`${AGAIN}.`, ['git merge-tree failed, as when an object is missing.']);
        }
        commit = space.ok(['commit-tree', tree, '-m', 'undo']).trim();
      }
    }
    const { changes, files } = changesOf(space, from, commit);
    if (files.length) return { why: 'undo cannot write these files', files };
    const stopped = blocked(space, from, commit, changes);
    return stopped.length ? { why: 'undo cannot write these files', files: stopped }
      : { changes, commit };
  }

  // changesOf returns { changes, files }: the paths that differ between the commits from and
  // commit, and in files each one whose name is not UTF-8.
  function changesOf(space, from, commit) {
    const out = git.names(space.ok(['diff-tree', '-r', '-z', '--no-renames', '--raw',
      from, commit], { raw: true }));
    const changes = [];
    const files = [];
    for (let at = 0; at + 1 < out.length; at += 2) {
      const [old, now, oldId, newId] = out[at].text.slice(1).split(' ');
      const { text: file, utf8 } = out[at + 1];
      if (utf8) changes.push({ file, old, now, oldId, newId });
      else files.push(file);
    }
    return { changes, files };
  }

  // blocked returns the files of changes that keep the undo from being written as git would
  // write it: a submodule, a path under .qory, a path that leaves the checkout or is in a git
  // folder, a file that becomes a folder or the other way round, two paths that are one on a disk
  // that ignores case, each compared as folded reads them, a file with a filter such as
  // Git LFS, ident, another encoding or CRLF line ends, whose file differs from its blob, and a
  // file whose lines were merged although an attribute names another way to merge it.
  function blocked(space, from, commit, changes) {
    const all = changes.map((one) => one.file);
    const files = new Set(changes.filter(({ old, now }) => old === MODULE || now === MODULE)
      .map((one) => one.file));
    // taken has the paths of each folded path.
    const names = new Map(all.map((file) => [file, folded(file)]));
    const taken = new Map();
    for (const [file, name] of names) taken.set(name, [...(taken.get(name) || []), file]);
    for (const [file, name] of names) {
      if (git.isQory(name) || name.split('/').some((one) => /^(?:\.{0,2}|\.git)$/.test(one))) {
        files.add(file);
      }
      if (taken.get(name).length > 1) files.add(file);
      for (const one of above(name).flatMap((folder) => taken.get(folder) || [])) {
        files.add(file).add(one);
      }
    }
    // merge-tree writes a blob to the space only when no commit has it: the lines of both sides.
    const merged = new Set(changes.filter(({ newId }) => fs.existsSync(path.join(space.dir,
      'objects', newId.slice(0, 2), newId.slice(2)))).map((one) => one.file));
    const plain = ['unspecified', 'unset'];
    const wrong = { filter: (value) => !plain.includes(value),
      'working-tree-encoding': (value) => !plain.includes(value),
      ident: (value) => value === 'set',
      eol: (value) => value === 'crlf',
      merge: (value, file) => !['unspecified', 'set', 'text'].includes(value) && merged.has(file) };
    // The attributes before and after, as the undo can change .gitattributes too.
    for (const tree of all.length ? [from, commit] : []) {
      const out = space.ok(['check-attr', `--source=${tree}`, '-z', '--stdin', ...ATTRIBUTES],
        { input: all.join('\0') }).split('\0');
      for (let at = 0; at + 2 < out.length; at += 3) {
        if (wrong[out[at + 1]](out[at + 2], out[at])) files.add(out[at]);
      }
    }
    return [...files].sort();
  }

  // write writes changes into the files of the checkout, and stages and commits nothing. It
  // throws Missing, and changes nothing, when a file or its index entry differs from HEAD or a
  // new path is taken. blocked refuses paths that are one on some disk; as a second guard, each
  // path is used only below real folders, looked up right before, so that no link that this undo
  // wrote leads out of the checkout.
  function write(space, changes, shown) {
    const blob = (mode, id) => (mode === NONE ? null
      : space.ok(['cat-file', 'blob', id], { raw: true }));
    const files = changes.map((one) => ({ ...one, at: path.join(space.top, one.file),
      before: blob(one.old, one.oldId), after: blob(one.now, one.newId) }));
    // The index is read with the empty config of the space, and nothing writes it.
    const staged = new Set(space.ok(['diff-index', '--cached', '--name-only', '-z',
      '--no-renames', space.head], { index: space.index }).split('\0'));
    const changed = files.filter((one) => staged.has(one.file) || !untouched(space.top, one));
    if (changed.length) {
      throw new Missing('Commit or undo each change of these files, then run undo again.',
        changed.slice(0, 10).map((one) => shown(one.file)));
    }
    const inside = (file) => {
      if (!realAbove(space.top, file)) {
        throw new Missing('Restore the files that git status lists: undo stopped halfway.',
          [`A folder above ${shown(file)} is a link or a file.`]);
      }
    };
    for (const { file, at, before } of files) {
      if (before === null) continue;
      inside(file);
      fs.rmSync(at);
      // git removes a folder with its last file.
      for (const folder of above(file).reverse()) {
        try {
          fs.rmdirSync(path.join(space.top, folder));
        } catch {
          break;
        }
      }
    }
    for (const { file, at, now, after } of files) {
      if (after === null) continue;
      inside(file);
      fs.mkdirSync(path.dirname(at), { recursive: true });
      if (now === LINK) fs.symlinkSync(after, at);
      else fs.writeFileSync(at, after, { flag: 'wx', mode: now === '100755' ? 0o777 : 0o666 });
    }
  }

  // untouched reports whether the checkout top has file as HEAD has it: nothing at a path that
  // HEAD lacks, else the same kind, bytes and executable bit, below real folders only, so that
  // no link leads a write out of the checkout.
  function untouched(top, { file, at, old, before }) {
    if (!realAbove(top, file)) return false;
    const stat = fs.lstatSync(at, { throwIfNoEntry: false });
    if (!stat || before === null) return !stat && before === null;
    if (old === LINK) {
      return stat.isSymbolicLink() && fs.readlinkSync(at, { encoding: 'buffer' }).equals(before);
    }
    return stat.isFile() && Boolean(stat.mode & 0o100) === (old === '100755') &&
      fs.readFileSync(at).equals(before);
  }

  return { within, find, missing, startOf, compare, reverse, write };
};

module.exports.foldCase = foldCase;
