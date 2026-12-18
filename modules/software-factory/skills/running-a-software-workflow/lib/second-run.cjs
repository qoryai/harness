// The second run of the locked checks, which `run locked --second-run` makes and matrix
// reads. A check folder is the folder of a locked file, with its subfolders. In Build the top
// folder of a repository is never one; in Verify a locked file at the top folder makes the
// top folder a check folder, as qory puts back the whole repository for the folder `.` of
// put_back.folders. A folder above is each folder between a check folder and the top folder,
// and the top folder. The second run makes a copy of the checkout in which each file
// of a check folder that the change adds, changes or deletes is as on its base commit, except
// the locked files and each path of put_back.keep of the step manifest of the lock, with the
// files below it, as qory keeps them. The base
// of the run's repository is the lock's commit, and the base of a further repository is its
// commit in qory.start_commits, or, in Verify, where the start of the run is the head, its
// commit in put_back.base of the step manifest of the lock. The base of the folder of a change
// request is always its commit in put_back.base: the head of that folder when the checks were
// locked. An untracked file in a check
// folder is never copied. Every
// locked check then runs once more in the copy, and a check whose result differs between the
// two runs is a finding, as is a binary file that the change adds or changes in a check folder.
// In Verify, qory makes the copy and runs the checks in it before the session, and the second
// run reads those results. Each record of the second run has the bases that it read, and
// matrix computes them again from the lock and $QORY_HARNESS_HOME/inputs.json (readOf). matrix
// counts a record only when each result that it judged is in the step results (unproven).
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const git = require('./git.cjs');
const { MAX_STEP_BYTES, appStart, regular, printable } = require('./runner.cjs');
const { FOLDERS } = require('./start.cjs');

// git's test for a binary file: a NUL byte in the first 8000 bytes of the blob.
const FIRST_FEW_BYTES = 8000;
// The most paths of one call of git checkout.
const CHUNK = 500;
// The file of the folders and the changed files, which the tamper review reads.
const FOLDERS_FILE = path.join('.reports', 'check-folders.json');
// The folders below the top folder of the run's repository that hold other repositories: the
// further repositories, which qory fetches read-only, and the folders of change requests.
const FURTHER = '.qory/repositories';
const HOMES = [FURTHER, FOLDERS];

// isRequestFolder reports whether folder, the folder of a locked file below the top folder,
// is the folder of a change request. Its base is always the one of the lock: the writer
// committed the check there after the start of the run.
const isRequestFolder = (folder) => folder.startsWith(`${FOLDERS}/`);

// The folder of the review copies, one folder per record of the second run, below the
// artifact folder. Each has the listed files of each further repository as HEAD has them.
const REVIEW_FOLDER = path.join('.reports', 'review');

// isTreeConfig reports whether file, a path below the top folder, is a file that git reads
// from the working tree and that changes how git writes the files of a checkout, by
// gitattributes(5) and gitmodules(5): a .gitattributes file of any folder, with its text,
// eol, ident, filter and working-tree-encoding attributes, and .gitmodules of the top folder.
// git also reads .gitignore and .mailmap from the tree, and neither changes a file that git
// writes. The names count in any case: on a file system that folds case, git reads
// .GitAttributes of the working tree as .gitattributes.
const isTreeConfig = (file) => path.posix.basename(file).toLowerCase() === '.gitattributes' ||
  String(file).toLowerCase() === '.gitmodules';

// folderOf returns the folder of file, a path below the top folder, ending in /, or '' for the
// top folder.
const folderOf = (file) => {
  const dir = path.posix.dirname(file);
  return dir === '.' ? '' : `${dir}/`;
};

// realOf returns the path of rel, a path below top, as the file system names it: the real
// path of the deepest entry of rel that exists, with the rest of rel after it. On a file
// system that folds case or Unicode forms, Checks/a and checks/a then have one real path.
// A link at the end of rel is not followed, so a link to a check folder is no check folder.
function realOf(top, rel) {
  const parts = String(rel).split('/').filter(Boolean);
  for (let count = parts.length; count >= 0; count -= 1) {
    const at = path.join(top, ...parts.slice(0, count));
    try {
      if (count && count === parts.length && fs.lstatSync(at).isSymbolicLink()) continue;
      return path.join(fs.realpathSync.native(at), ...parts.slice(count));
    } catch {
      // The entry does not exist: try the folder above it.
    }
  }
  return null;
}

// within reports whether the real path full is folder or below it.
const within = (full, folder) => full === folder || full.startsWith(`${folder}${path.sep}`);

// places returns { checksOf, isAbove, isLocked } of the repository at top: checksOf(rel)
// returns each check folder that has rel, a path below top, in it or below it, by its
// written path or by its real path, so that a link that replaces a folder of a check folder
// leaves the paths below it in that check folder. isAbove(rel) reports whether the folder rel
// is a folder above, and isLocked(rel) whether rel is a locked file, each by real path, as
// realOf returns it.
function places(top, checkFolders, above, locked) {
  const checks = checkFolders.map((folder) => [folder, realOf(top, folder)]);
  const aboveReal = new Set(above.map((folder) => realOf(top, folder)));
  const lockedReal = new Set([...locked].map((file) => realOf(top, file)));
  return {
    checksOf: (rel) => {
      const full = realOf(top, rel);
      const written = `${path.posix.normalize(String(rel))}/`;
      return checks.filter(([folder, real]) => written.startsWith(folder) ||
        (full && real && within(full, real))).map(([folder]) => folder);
    },
    isAbove: (rel) => aboveReal.has(realOf(top, rel)),
    isLocked: (rel) => locked.has(rel) || lockedReal.has(realOf(top, rel)),
  };
}

// brief returns file, or its start and its end with ... between them when it has more than
// size characters, so that a first line keeps its fix within 100 characters.
function brief(file, size = 40) {
  const chars = [...String(file)];
  if (chars.length <= size) return String(file);
  const head = Math.ceil((size - 3) / 2);
  return `${chars.slice(0, head).join('')}...${chars.slice(head - size + 3).join('')}`;
}

// fit returns the line that make returns for text, with text shortened by brief so that the
// line has at most 100 characters.
const fit = (make, text) => make(brief(printable(text),
  Math.max(12, 100 - [...make('')].length)));

// aboveOf returns each folder between folder and the top folder, and the top folder.
function aboveOf(folder) {
  const out = [];
  for (let at = folderOf(folder.replace(/\/$/, '')); ; at = folderOf(at.replace(/\/$/, ''))) {
    out.push(at);
    if (at === '') return out;
  }
}

// stepIds returns the step id of each check of checks, in order: its criterion and the count
// of the checks of that criterion up to it, such as ac-1-2. The step manifest of the lock names
// the step of checks[i] so, and qory writes its results to a folder of that name.
function stepIds(checks) {
  const seen = new Map();
  return checks.map((check) => {
    const criterion = check && typeof check === 'object' ? String(check.criterion) : '';
    seen.set(criterion, (seen.get(criterion) || 0) + 1);
    return `${criterion}-${seen.get(criterion)}`;
  });
}

module.exports = (lib) => {
  const { Missing, artifactFolder, isObject, writeJson } = lib;
  const starts = require('./start.cjs')(lib);

  const short = (commit) => commit.slice(0, 12);

  // manifestOf returns { kept, again, minutes, results, repositories, install } of the step
  // manifest of lock, as readLock returns it: kept is the set of the paths of put_back.keep,
  // each from the top of the run's repository, a path of a further repository below its
  // folder; again is the set of the ids of put_back.steps, the checks that run a second time;
  // minutes maps the id of each step to its minutes, the limit that qory gave it, results to
  // its result_file, relative to the folder of its repository, where qory runs the step,
  // repositories to its repository, and install is the list of install, each entry that is an
  // object. A lock with no step manifest has none of them.
  function manifestOf(lock) {
    const manifest = isObject(lock.data.step_manifest) ? lock.data.step_manifest : {};
    const putBack = isObject(manifest.put_back) ? manifest.put_back : {};
    const keep = Array.isArray(putBack.keep) ? putBack.keep : [];
    const steps = (Array.isArray(manifest.steps) ? manifest.steps : [])
      .filter((one) => isObject(one) && typeof one.id === 'string');
    // The manifest names a repository as the listed files of the lock name it (lockedFiles of
    // the lock type): a folder of a change request by its name, a further repository as
    // QORY_RUN_REPOSITORIES does.
    const homes = new Map((lock.files || []).filter((one) => one.name !== undefined)
      .map((one) => [one.name, one.folder]));
    const folderOfRepo = (name) => homes.get(name) || path.posix.join(FURTHER, name);
    return {
      results: new Map(steps.filter((one) => typeof one.result_file === 'string')
        .map((one) => [one.id, one.result_file])),
      kept: new Set(keep.filter((one) => isObject(one) && typeof one.path === 'string')
        .map((one) => (typeof one.repository === 'string'
          ? `${folderOfRepo(one.repository)}/${one.path}` : one.path))),
      again: new Set((Array.isArray(putBack.steps) ? putBack.steps : [])
        .filter((one) => typeof one === 'string')),
      minutes: new Map(steps.map((one) => [one.id, one.minutes])),
      repositories: new Map(steps.filter((one) => typeof one.repository === 'string')
        .map((one) => [one.id, one.repository])),
      install: (Array.isArray(manifest.install) ? manifest.install : []).filter(isObject),
    };
  }

  // lockBases returns the base commit of each further repository in put_back.base of the step
  // manifest of lock, by the name of the repository: the commits that qory puts back from.
  function lockBases(lock) {
    const manifest = isObject(lock.data.step_manifest) ? lock.data.step_manifest : {};
    const base = isObject(manifest.put_back) && Array.isArray(manifest.put_back.base)
      ? manifest.put_back.base : [];
    return new Map(base.filter((one) => isObject(one) && typeof one.repository === 'string')
      .map((one) => [one.repository, one.commit]));
  }

  // sourceOf returns { version, sha256 } of source.json of folder, the step results: the
  // version of the artifact type that qory ran before the session, and the SHA-256 of its
  // file main. qory writes source.json from the host, by the pin rule of the process, before
  // the steps run. A missing or broken source.json, one of more than MAX_STEP_BYTES, or one of
  // another type or file throws Missing: a call again reads the same file, so each line sends
  // the session to a member.
  function sourceOf(folder, type, main) {
    const lack = 'Report to a member: the step results lack source.json, the lock that qory ' +
      'ran.';
    let data = null;
    try {
      const file = path.join(folder, 'source.json');
      const stat = fs.lstatSync(file);
      if (!stat.isFile()) throw new Error('no file');
      if (stat.size > MAX_STEP_BYTES) {
        throw new Missing(lack, [`source.json of the step results has more than ` +
          `${MAX_STEP_BYTES / 1024 / 1024} MiB, so the lock of their results is unknown.`]);
      }
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      if (error instanceof Missing) throw error;
      if (error.code === 'ENOENT') {
        throw new Missing(lack, ['The step results have no source.json, so the lock of their ' +
          'results is unknown.']);
      }
    }
    if (!isObject(data) || typeof data.artifact !== 'string' ||
      !Number.isInteger(data.version) || data.version < 1 || typeof data.file !== 'string' ||
      typeof data.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(data.sha256)) {
      throw new Missing(lack, ['source.json of the step results is no object with artifact, ' +
        'version, file and sha256, so the lock of their results is unknown.']);
    }
    if (data.artifact !== type || data.file !== main) {
      const shown = (text) => JSON.stringify(brief(printable(text)));
      throw new Missing(`Report to a member: the step results are of another artifact than ` +
        `${type}.`, [`source.json of the step results has the artifact ${shown(data.artifact)} ` +
        `and the file ${shown(data.file)}, and the lock is ${type} with the file ${main}.`]);
    }
    return { version: data.version, sha256: data.sha256 };
  }

  // real returns the real path of file, or null when it does not exist.
  const real = (file) => {
    try {
      return fs.realpathSync(file);
    } catch {
      return null;
    }
  };

  // baseOf returns { base, head } of the repository repo, or { problem }: a fix and a cause,
  // whose second line is the reason that matrix gives. The base of a further repository is
  // its start commit in commits, the start of the run; in a session with step results, where
  // the start of the run is the head, and for the folder of a change request, it is its
  // commit in locked, as lockBases returns it.
  // The base must be a commit of the checkout: before Verify's steps, qory fetches the history
  // from each base of the lock to the head, and a checkout that lacks one gives a problem.
  function baseOf(io, repo, commits, locked = null) {
    const again = 'then run locked --second-run again';
    if (repo.folder === '') {
      const commit = repo.lockCommit;
      const head = git.head(repo.top, io.env);
      if (typeof commit !== 'string' || !git.resolve(repo.top, io.env, commit)) {
        const shown = typeof commit === 'string' ? short(commit) : 'none';
        return { problem: [`Restore commit ${shown} of the lock in the checkout, ${again}.`,
          `The checkout has no commit ${shown} of the lock, so no check ran a second time.`] };
      }
      if (!git.descends(repo.top, io.env, commit, head)) {
        return { problem: [`Restore the history of the lock's commit on HEAD, ${again}.`,
          `HEAD does not descend from ${short(commit)}, the lock's commit, so no check ran a ` +
          'second time.'] };
      }
      return { base: commit, head };
    }
    const name = repo.repository;
    if (!commits && !locked) {
      return { problem: [`Give run locked --second-run --inputs with the inputs.json of the run.`,
        `Without it the start commit of the further repository ${name} is unknown, so no ` +
        'check ran a second time.'] };
    }
    const top = real(repo.top);
    let found = null;
    try {
      found = top && real(git.top(Missing, repo.top, io.env)) === top;
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
    }
    if (!found) {
      return { problem: [fit((one) => `Report to a member: ${one} is not the top folder of ` +
        'a repository.', repo.folder), `The further repository ${printable(name)} has no ` +
        'checkout there, so no check ran a second time.'] };
    }
    const head = git.head(repo.top, io.env);
    if (locked) {
      const commit = locked.get(name);
      if (typeof commit !== 'string') {
        return { problem: [fit((one) => 'Report to a member: the lock has no base commit of ' +
          `${one}.`, name), 'put_back.base of the step manifest has no commit of ' +
          `${printable(name)}, so no check ran a second time.`] };
      }
      if (!git.descends(repo.top, io.env, commit, head)) {
        return { problem: [fit((one) => `Restore the history of ${one} on its HEAD, ${again}.`,
          name),
          `HEAD of ${printable(name)} does not descend from ${short(commit)}, its base ` +
          'commit in the lock, so no check ran a second time.'] };
      }
      return { base: commit, head };
    }
    const entries = commits.filter((one) => real(one.path) === top);
    if (new Set(entries.map((one) => one.commit)).size !== 1) {
      return { problem: [fit((one) => 'Report to a member: inputs.json lists no single start ' +
        `commit of ${one}.`, name),
        `qory.start_commits has ${entries.length ? 'two commits' : 'no entry'} for ` +
        `${printable(repo.folder)}, so no check ran a second time.`] };
    }
    const { commit } = entries[0];
    if (!git.descends(repo.top, io.env, commit, head)) {
      return { problem: [fit((one) => `Restore the history of ${one} on its HEAD, ${again}.`,
        name),
        `HEAD of ${printable(name)} does not descend from ${short(commit)}, its start ` +
        'commit, so no check ran a second time.'] };
    }
    return { base: commit, head };
  }

  // isBinary reports whether the blob of file at commit has a NUL byte in its first
  // FIRST_FEW_BYTES bytes, as git tests a file for a diff, so that no attribute of the change
  // hides a binary file. A blob that cannot be read, such as a submodule, or one larger than
  // git.cjs reads, counts as binary: the review cannot read it either.
  function isBinary(top, env, commit, file) {
    const ran = git.git(top, ['cat-file', 'blob', `${commit}:${file}`], { env, raw: true });
    if (ran.error || ran.status !== 0) return true;
    return ran.stdout.subarray(0, FIRST_FEW_BYTES).includes(0);
  }

  // untrackedOf returns each untracked entry of the checkout at top, a folder ending in /, as
  // `git ls-files --others --directory` lists it, also when git ignores it.
  const untrackedOf = (top, env) => git.ok(Missing, top, ['ls-files', '-z', '--others',
    '--directory'], 'Run run locked --second-run in the checkout of the work', { env })
    .split('\0').filter(Boolean);

  // without returns the entries of the folder entry, a path below top that ends in /, with
  // each folder that has skip below it opened, so that skip is in none of them.
  function without(top, entry, skip) {
    if (!skip.startsWith(entry)) return [entry];
    if (skip === entry || !entry.endsWith('/')) return [];
    let names;
    try {
      names = fs.readdirSync(path.join(top, entry), { withFileTypes: true });
    } catch {
      return [entry];
    }
    return names.flatMap((one) => without(top,
      `${entry}${one.name}${one.isDirectory() ? '/' : ''}`, skip));
  }

  // dirtyOf returns each path of the further repository name at top that differs from its
  // HEAD or that git does not track and does not ignore, with the paths under .qory, which
  // the checkout of the work leaves out for the run's repository only. A folder that does not
  // exist, or in which git finds no repository, exit 128 with "not a git repository", has
  // none: baseOf reports it. Any other failure of git status stops the call of verb, such as
  // run locked, as the clean test has no result. An untracked file of results, the Result
  // files of the checks of the repository, is output of a check, not a change.
  function dirtyOf(top, env, name, verb, results = new Set()) {
    try {
      const found = git.changes(Missing, top, env);
      return found.paths.filter((file) => !found.ignores.has(file) &&
        !(found.untracked.has(file) && results.has(path.posix.normalize(file))));
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      try {
        fs.lstatSync(top);
      } catch {
        return [];
      }
      const probe = git.git(top, ['rev-parse', '--git-dir'], { env });
      if (!probe.error && probe.status === 128 &&
        /^fatal: not a git repository/m.test(String(probe.stderr))) return [];
      if (error.message === git.OWNER[0]) throw error;
      throw new Missing(fit((one) => `Run ${verb} again: git status failed in ${one}.`, name),
        [...error.message.split('\n').slice(1), ...(error.more || [])]);
    }
  }

  // writeReview writes each listed file of each further repository of repos that has a
  // blob at its head commit to the review copy of the record id, from the objects of that
  // repository, so that code that a check runs and that rewrites a file of the checkout
  // changes nothing that the review reads. Each file of the copy is read-only; its folders
  // stay writable, so that qory removes the artifact folder at the end of the run. It sets
  // reviewCopy of each such repository to its folder in the copy, and unread to the paths
  // that it cannot write there, such as a submodule, each of which it marks unread: the
  // review cannot read them. A path with a .. segment, which would lead out of the copy,
  // stops the call before any file is written.
  // shortcut: in Build, code that a check runs can still make a file writable, or replace it,
  // and change it; replace the copy with one that qory writes outside the session.
  function writeReview(io, repos, id) {
    const root = path.join(artifactFolder(io), REVIEW_FOLDER, id);
    const further = repos.filter((one) => one.folder !== '' && !one.problem);
    for (const repo of further) {
      const out = repo.files.find((one) => one.path.split('/').includes('..'));
      if (out) {
        throw new Missing(fit((one) => `Remove ${one}: a path with a .. segment leads out of ` +
          'the review copy.', out.path), [`${printable(repo.repository)} has the path ` +
          `${printable(out.path)}, so no check ran a second time.`]);
      }
    }
    for (const repo of further) {
      repo.reviewCopy = path.join(root, repo.folder);
      repo.unread = [];
      fs.mkdirSync(repo.reviewCopy, { recursive: true });
      for (const one of repo.files.filter((file) => !['D', 'untracked'].includes(file.status))) {
        const ran = git.git(repo.top, ['cat-file', 'blob', `${repo.head}:${one.path}`],
          { env: io.env, raw: true });
        try {
          if (ran.error || ran.status !== 0) throw new Error('no blob');
          const target = path.join(repo.reviewCopy, one.path);
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, ran.stdout, { mode: 0o444 });
        } catch {
          one.unread = true;
          repo.unread.push(one.path);
        }
      }
    }
  }

  // layout returns the repositories of the lock, each { repository, folder, top, base, head,
  // problem, checkFolders, above, places, files }, and writes FOLDERS_FILE and the review
  // copy of each further repository, as writeReview does. A further repository with a path
  // that differs from its HEAD, or that git does not track, has a problem. A file of
  // isTreeConfig in a check folder or a folder above, with any status, has tree_config true:
  // it changes how git writes the copy, so it blocks, as a binary file does, and its checks
  // are each check folder at or below its folder.
  // repository is null for the run's repository, whose folder is '', and the path of
  // QORY_RUN_REPOSITORIES for a further repository under .qory/repositories. Each entry of
  // files is { path, status, binary, where, put_back }, with path below the top folder of the
  // repository: where is check for a file in a check folder, and above for a file directly in
  // a folder above, by real path. status is A, M, D or T from `git diff --name-status`,
  // untracked, or uncommitted for a tracked file that differs from HEAD. checks is the list
  // of the check folders that have the file, which FOLDERS_FILE leaves out. kept is the set
  // of the paths that the second run leaves as HEAD has them, each with the files below it,
  // from the top of the run's repository, as manifestOf returns it. results maps the folder
  // of each repository to the set of the Result files of its checks, relative to that folder,
  // which are output, not files of the change. With topFolder, in Verify, a locked file at
  // the top folder makes the top folder, '', a check folder, which FOLDERS_FILE shows as `.`;
  // then an untracked entry under .qory of the run's repository is no file of the change.
  function layout(io, { top, lock, commits, kept, results = new Map(), shown, record,
    topFolder = false, locked = null }) {
    const byFolder = new Map();
    for (const file of lock.files) {
      if (!byFolder.has(file.folder)) {
        byFolder.set(file.folder, { repository: file.entry.repository === undefined ? null
          : file.folder.split('/').slice(2).join('/'), folder: file.folder,
        top: path.join(top, file.folder), locked: new Set() });
      }
      byFolder.get(file.folder).locked.add(path.posix.normalize(file.path));
    }
    if (!byFolder.has('')) {
      byFolder.set('', { repository: null, folder: '', top, locked: new Set() });
    }
    const repos = [...byFolder.values()].sort((a, b) => a.folder.localeCompare(b.folder));
    for (const repo of repos) {
      repo.lockCommit = lock.data.commit;
      repo.checkFolders = [...new Set([...repo.locked].map(folderOf)
        .filter((one) => one || topFolder))].sort();
      const above = new Set(['', ...repo.checkFolders.flatMap(aboveOf)]);
      repo.above = [...above].filter((one) => !repo.checkFolders.includes(one)).sort();
      Object.assign(repo, baseOf(io, repo, commits,
        locked || (isRequestFolder(repo.folder) ? lockBases(lock) : null)));
      const outputs = results.get(repo.folder) || new Set();
      const dirty = repo.problem || repo.folder === '' ? []
        : dirtyOf(repo.top, io.env, repo.repository, 'run locked --second-run', outputs);
      if (dirty.length) {
        repo.problem = [fit((one) => `Commit or remove the changes in ${one}, then run locked ` +
          '--second-run again.', repo.repository), `${printable(repo.repository)} has ` +
          `${dirty.length === 1 ? '1 file that differs' : `${dirty.length} files that differ`} ` +
          'from its HEAD or that git does not track, so no check ran a second time.'];
      }
      repo.places = places(repo.top, repo.checkFolders, repo.above, repo.locked);
      repo.files = [];
      if (repo.problem) continue;
      const { checksOf, isAbove, isLocked } = repo.places;
      const full = (file) => (repo.folder ? `${repo.folder}/${file}` : file);
      // isKept reports whether file is a path of kept or lies below one.
      const isKept = (file) => [...kept].some((one) => full(file) === one ||
        full(file).startsWith(`${one}/`));
      const below = (file) => repo.checkFolders.filter((one) => one.startsWith(folderOf(file)));
      // configOf returns the fields of a file of isTreeConfig directly in a folder above.
      const configOf = (file) => (isTreeConfig(file) ? { tree_config: true,
        checks: below(file) } : { checks: [] });
      // inCheck returns the fields of a file of isTreeConfig in the check folders checks: its
      // attributes reach each check folder below its folder too.
      const inCheck = (file, checks) => (isTreeConfig(file) ? { tree_config: true,
        checks: [...new Set([...checks, ...below(file)])].sort() } : {});
      const fix = 'Run run locked --second-run in the checkout of the work';
      const out = git.ok(Missing, repo.top, ['diff', '--no-ext-diff', '--no-textconv',
        '--no-renames', '--name-status', '-z', repo.base, repo.head, '--'], fix,
      { env: io.env }).split('\0');
      for (let at = 0; at + 1 < out.length; at += 2) {
        const status = out[at].charAt(0);
        const file = out[at + 1];
        if (isLocked(file)) continue;
        const checks = checksOf(file);
        const where = checks.length ? 'check' : isAbove(folderOf(file)) ? 'above' : null;
        if (!where) continue;
        repo.files.push({ path: file, status, where, checks,
          binary: status !== 'D' && isBinary(repo.top, io.env, repo.head, file),
          put_back: where === 'check' && !isKept(file),
          ...(where === 'above' ? configOf(file) : inCheck(file, checks)) });
      }
      // A tracked file of a check folder that differs from HEAD is not in the clone either.
      // The clean tests of the first run and of dirtyOf stop a run with one; this list keeps
      // such a file in the record when a test misses it.
      const listed = new Set(repo.files.map((one) => one.path));
      const edited = git.ok(Missing, repo.top, ['diff', '--no-ext-diff', '--no-textconv',
        '--no-renames', '--name-only', '-z', 'HEAD', '--'], fix, { env: io.env }).split('\0');
      for (const file of edited.filter((one) => one && !listed.has(one) && !isLocked(one))) {
        const checks = checksOf(file);
        if (!checks.length) continue;
        repo.files.push({ path: file, status: 'uncommitted', where: 'check', checks,
          binary: false, put_back: !isKept(file), ...inCheck(file, checks) });
      }
      // An untracked file of a check folder is never copied: the copy has none. A file that
      // git lists as untracked under a name of another Unicode form than its tracked name is
      // listed once.
      const seen = new Set(repo.files.map((one) => realOf(repo.top, one.path)));
      for (const entry of untrackedOf(repo.top, io.env)) {
        if (!checksOf(entry).length || (repo.folder === '' && git.isQory(entry))) continue;
        const left = [...outputs].reduce((list, skip) => list.flatMap((one) =>
          without(repo.top, one, skip)), [entry]);
        for (const one of left) {
          if (seen.has(realOf(repo.top, one))) continue;
          repo.files.push({ path: one, status: 'untracked', where: 'check',
            checks: checksOf(one), binary: false, put_back: true,
            ...inCheck(one, checksOf(one)) });
        }
      }
      // An untracked file of isTreeConfig directly in a folder above, also one that git
      // ignores, is copied into the copy before the files are put back, so it blocks too.
      // A tracked or listed file counts by real path, so that .GitAttributes of the index is
      // no untracked .gitattributes on a file system that folds case.
      const names = (folder) => [`${folder}.gitattributes`, ...(folder ? [] : ['.gitmodules'])];
      const known = new Set([...git.ok(Missing, repo.top, ['ls-files', '-z', '--',
        ...repo.above.flatMap(names).map((one) => `:(literal,icase)${one}`)],
      fix, { env: io.env, magic: true }).split('\0').filter(Boolean),
      ...repo.files.map((one) => one.path)].map((one) => realOf(repo.top, one)));
      for (const folder of repo.above) {
        for (const file of names(folder)) {
          try {
            fs.lstatSync(path.join(repo.top, file));
          } catch {
            continue;
          }
          if (known.has(realOf(repo.top, file))) continue;
          repo.files.push({ path: file, status: 'untracked', where: 'above', binary: false,
            put_back: false, ...configOf(file) });
        }
      }
    }
    writeReview(io, repos, record);
    // A file directly in a folder above that the review copy lacks is a finding of each check
    // at or below its folder.
    for (const repo of repos) {
      for (const one of repo.files.filter((file) => file.unread && file.where === 'above')) {
        one.checks = repo.checkFolders.filter((folder) => folder.startsWith(folderOf(one.path)));
      }
    }
    writeJson(path.join(artifactFolder(io), FOLDERS_FILE), {
      commit: git.head(top, io.env), lock: lock.number, record,
      repositories: repos.map((repo) => ({
        repository: repo.repository, folder: repo.folder,
        checkout: shown(realOf(repo.top, '') || repo.top), base: repo.base || null,
        ...(repo.reviewCopy ? { review_copy: shown(repo.reviewCopy) } : {}),
        ...(repo.unread && repo.unread.length ? { unread: repo.unread.map(shown) } : {}),
        ...(repo.problem ? { problem: repo.problem[1] } : {}),
        check_folders: repo.checkFolders.map((one) => shown(one || '.')),
        folders_above: repo.above.map(shown),
        files: repo.files.map(({ checks, ...one }) => ({ ...one, path: shown(one.path) })),
      })),
    });
    return repos;
  }

  // copyEntry copies the entry rel of the folder from to the folder to, as decide returns for
  // it: skip leaves it out, open copies each entry in it, and copy copies it with each folder
  // below it. A link stays a link. A .git folder or file, and an entry that is no file, folder
  // or link, such as a FIFO, are left out.
  function copyEntry(from, to, rel, decide) {
    const what = decide(rel);
    if (what === 'skip') return;
    const source = path.join(from, rel);
    if (what === 'open') {
      let names = [];
      try {
        names = fs.readdirSync(source);
      } catch {
        names = [];
      }
      for (const name of names) copyEntry(from, to, `${rel}/${name}`, decide);
      return;
    }
    const target = path.join(to, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(source, target, { recursive: true, verbatimSymlinks: true, filter: (one) => {
      if (path.basename(one) === '.git') return false;
      const stat = fs.lstatSync(one);
      return stat.isFile() || stat.isDirectory() || stat.isSymbolicLink();
    } });
  }

  // clone writes a clone of the repository at source, at commit, to target, which shares the
  // objects of source: git then reads a commit of source in it, and writes nothing in source.
  // fix is the start of the fix line of a failure.
  function clone(io, source, target, commit, fix = 'Run run locked --second-run again') {
    fs.mkdirSync(target, { recursive: true });
    // The clone reads source by a path, which git counts as the file transport.
    git.ok(Missing, source, ['clone', '-q', '--shared', '--no-checkout', '--', source, target],
      fix, { env: io.env, set: { GIT_ALLOW_PROTOCOL: 'file' } });
    git.ok(Missing, target, ['checkout', '-q', '--detach', commit], fix, { env: io.env });
  }

  // makeCopy writes the copy of the checkout at top to a new folder of the system's temporary
  // folder, and returns that folder. The caller removes it. Each repository is a clone at its
  // HEAD, with each file that putBack lists as on its base: an added file is removed, and the
  // others are checked out from the base. The untracked entries of each repository are copied, such
  // as installed dependencies, except the entries of check folders, the Result files of the checks
  // of the repository, and the folder .qory, of which only the further repositories and the folders
  // of change requests count. results maps the folder of each repository to the set of those Result
  // files, relative to that folder.
  // shortcut: a filter driver of the config of the checkout does not run in the clone, so a
  // file that one writes is in the copy as git stores it; read the config when a run needs it.
  function makeCopy(io, repos, results = new Map()) {
    const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'qory-second-run-')));
    return { folder, fill: () => {
      const further = repos.filter((repo) => repo.folder !== '').map((repo) => repo.folder);
      for (const repo of repos) {
        const target = path.join(folder, repo.folder);
        clone(io, repo.top, target, repo.head);
        const below = (rel, one) => one.startsWith(`${rel}/`);
        const outputs = [...(results.get(repo.folder) || [])];
        // A check folder, or an entry in one, is skipped, and a folder above is opened, by
        // real path, as layout tells them. A Result file is skipped, and a folder above it
        // opened.
        const decide = (rel) => {
          if (repo.places.checksOf(rel).length) return 'skip';
          if (repo.places.isAbove(rel)) return 'open';
          if (outputs.includes(rel)) return 'skip';
          if (outputs.some((one) => below(rel, one))) return 'open';
          if (repo.folder !== '') return 'copy';
          if (further.some((one) => rel === one)) return 'skip';
          if (rel === '.qory' || HOMES.includes(rel) || further.some((one) => below(rel, one))) {
            return 'open';
          }
          return git.isQory(rel) && !HOMES.some((one) => below(rel, one)) ? 'skip' : 'copy';
        };
        try {
          for (const entry of untrackedOf(repo.top, io.env)) {
            copyEntry(repo.top, target, entry.replace(/\/$/, ''), decide);
          }
        } catch (error) {
          if (error instanceof Missing) throw error;
          throw new Missing('Make the untracked files of the checkout readable, then run ' +
            'locked --second-run again.', [`The copy of the checkout failed: ${error.code ||
            error.message}.`]);
        }
        const back = repo.files.filter((one) => one.put_back && one.status !== 'untracked');
        for (const one of back.filter((file) => file.status === 'A')) {
          fs.rmSync(path.join(target, one.path), { recursive: true, force: true });
        }
        const restore = back.filter((file) => file.status !== 'A').map((file) => file.path);
        for (let at = 0; at < restore.length; at += CHUNK) {
          git.ok(Missing, target, ['checkout', '-q', repo.base, '--',
            ...restore.slice(at, at + CHUNK)], 'Run run locked --second-run again',
          { env: io.env });
        }
      }
    } };
  }

  // writable makes the folder full and each folder below it writable, readable and open by
  // its user, so that a folder that a check made read-only can be removed. A link is not
  // followed.
  function writable(full) {
    try {
      if (!fs.lstatSync(full).isDirectory()) return;
      fs.chmodSync(full, 0o700);
      for (const name of fs.readdirSync(full)) writable(path.join(full, name));
    } catch {
      // The removal that follows reports what stays.
    }
  }

  // removeCopy removes the copy at folder, also when a check left a read-only folder in it,
  // and returns null, or the line of what stays when the removal fails: who is what made the
  // copy.
  function removeCopy(folder, who = 'the second run') {
    try {
      fs.rmSync(folder, { recursive: true, force: true });
      return null;
    } catch {
      writable(folder);
    }
    try {
      fs.rmSync(folder, { recursive: true, force: true });
      return null;
    } catch (error) {
      return fit((one) => `Remove ${one} by hand: ${who} left its copy there ` +
        `(${error.code || 'error'}).`, folder);
    }
  }

  // isFirst reports whether record is a record of run locked of the first run for the lock
  // number on commit, written in the run runId.
  const isFirst = (record, number, commit, runId) => record.verb === 'run' &&
    record.kind === 'locked' && record.second_run !== true && record.run_id === runId &&
    record.lock === number && record.commit === commit;

  // firstRun returns the newest record of the first run of run locked for the lock number on
  // commit, written in the run runId, when it is a full, clean run that ended with the results
  // of its checks, else null. A record of another run, or with no run, is left out. An older
  // record never stands in for a newer one that failed, and a record of a call that ended red
  // with every check green, because a locked file changed, shows nothing.
  function firstRun(root, number, commit, runId) {
    const newest = lib.readRecords(root).filter((record) => isFirst(record, number, commit,
      runId)).pop();
    if (!newest || newest.clean !== true || !Array.isArray(newest.criteria) ||
      newest.criteria.length !== 0 || !Array.isArray(newest.checks)) return null;
    if (Array.isArray(newest.changed) && newest.changed.length) return null;
    const swapped = newest.state === 'red' && newest.checks.every((one) => isObject(one) &&
      one.state === 'green');
    return swapped ? null : newest;
  }

  // secondRecords returns the records of the second run for the lock number on commit,
  // written in the run runId, oldest first.
  const secondRecords = (root, number, commit, runId) => lib.readRecords(root)
    .filter((record) => record.verb === 'run' && record.kind === 'locked' &&
      record.second_run === true && record.run_id === runId && record.lock === number &&
      record.commit === commit);

  // secondRun returns the newest record of the second run for the lock number on commit,
  // written in the run runId, when it compares the record first, has no uncommitted change and
  // no `changed` list, and has its checks or the reason that none ran, else null.
  function secondRun(root, first, number, commit, runId) {
    const newest = secondRecords(root, number, commit, runId).pop();
    if (!newest || typeof first.id !== 'string' || newest.first !== first.id ||
      newest.clean !== true) return null;
    if (Array.isArray(newest.changed) && newest.changed.length) return null;
    return Array.isArray(newest.checks) || typeof newest.not_run === 'string' ? newest : null;
  }

  // linkedRuns returns every record of the second run for the lock number on commit, written
  // in the run runId, that compares the record first and has its checks or the reason that
  // none ran, clean or not. A finding of any of them counts, so that a later green record
  // hides no red one.
  function linkedRuns(root, first, number, commit, runId) {
    if (typeof first.id !== 'string') return [];
    return secondRecords(root, number, commit, runId).filter((record) =>
      record.first === first.id &&
      (Array.isArray(record.checks) || typeof record.not_run === 'string'));
  }

  // readOf returns null when the record second, as secondRun returns it, read the bases of the
  // start of the run, else the reason that it is not verified. matrix computes them again: the
  // base of the run's repository is the commit of the lock version number, as lock --verify
  // reads it; the base of a further repository is its single entry of qory.start_commits in
  // $QORY_HARNESS_HOME/inputs.json, by the real path of its folder below top, or, in a
  // session with step results, its commit in put_back.base of the lock. A lock or an
  // inputs.json that cannot be read, and a record with no bases, are not verified. A record
  // with no bases gets the reason that it was written before records had them, by an older
  // harness.
  function readOf(io, second, number, top) {
    // reasonOf returns the reason for the Missing error, with its cause, the lines after the
    // fix, or its one line.
    const reasonOf = (error) => {
      const lines = [...error.message.split('\n'), ...(error.more || [])];
      return lib.cut('The record of run locked --second-run cannot be checked against the ' +
        `start of the run: ${(lines.length > 1 ? lines.slice(1) : lines).join(' ')}`, 2000);
    };
    let lock;
    let start;
    let steps;
    try {
      ({ start, steps } = starts.homeStart(io, undefined, undefined));
      const { lockType, readLock } = lib.lockReader;
      lock = readLock(io, lockType(io), number, 'matrix', { pinned: true });
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return reasonOf(error);
    }
    if (!lock.data) {
      return reasonOf(new Missing('', [`The stored ${lock.what} differs from index.json.`]));
    }
    const folders = [...new Set(['', ...lock.files.map((one) => one.folder)])]
      .sort((a, b) => a.localeCompare(b));
    const bases = folders.map((folder) => {
      if (folder === '') {
        return { folder, commit: typeof lock.data.commit === 'string' ? lock.data.commit : null };
      }
      // In a session with step results the start of the run is the head, and the base is the
      // commit that qory puts back from; the folder of a change request has that base always.
      if (steps.folder || isRequestFolder(folder)) {
        const commit = lockBases(lock).get(folder.split('/').slice(2).join('/'));
        return { folder, commit: typeof commit === 'string' ? commit : null };
      }
      const at = real(path.join(top, folder));
      const commits = [...new Set(start.commits.filter((one) => at && real(one.path) === at)
        .map((one) => one.commit))];
      return { folder, commit: commits.length === 1 ? commits[0] : null };
    });
    if (second.bases === undefined) {
      return 'The record of run locked --second-run was written before the second run stored ' +
        'its base commits, so it shows nothing.';
    }
    if (JSON.stringify(second.bases) !== JSON.stringify(bases)) {
      return 'The record of run locked --second-run has another base commit than the one ' +
        'the checks were locked on, so it shows nothing.';
    }
    return null;
  }

  // unproven returns null when each check of record, a record of run locked of pass, first or
  // second, has a result.json in folder, the step results of the run, at <pass>/<id>/ by
  // stepIds, whose SHA-256 is result_sha256 of the check; else the reason that the record shows
  // nothing. So a record that the session wrote before the results, or with a result that it
  // did not judge, counts for nothing, as does a check of the second run that did not run
  // again, ran false: the lock lists every step in put_back.steps. A result.json of more than
  // MAX_STEP_BYTES is not read, as for run locked. When the app of pass did not start
  // (appStart of lib/runner.cjs), the reason is its cause.
  function unproven(folder, record, pass) {
    const app = appStart(folder, pass);
    if (app) {
      return `The app did not start for the ${pass === 'first' ? '' : 'second run of the '}` +
        `locked checks. ${app}`;
    }
    const checks = Array.isArray(record.checks) ? record.checks : [];
    const ids = stepIds(checks);
    const verb = pass === 'first' ? 'run locked' : 'run locked --second-run';
    for (const [at, check] of checks.entries()) {
      const bytes = regular(path.join(folder, pass, ids[at], 'result.json'), MAX_STEP_BYTES);
      const sha256 = bytes && crypto.createHash('sha256').update(bytes).digest('hex');
      if (!isObject(check) || !sha256 || sha256 !== check.result_sha256) {
        const shown = isObject(check) ? printable(check.path) : String(at + 1);
        return `The record of ${verb} has a result of locked check \`${shown}\` that is not ` +
          'in the step results of the run, so it shows nothing.';
      }
    }
    return null;
  }

  // putBackText returns the finding of a check whose result differs between the two runs,
  // with each control character of a path escaped.
  function putBackText(list, id) {
    const files = list.map(printable);
    if (!files.length) {
      return `Put back the files beside locked check ${id}: they change its result.`;
    }
    if (files.length === 1) {
      return `Put back ${files[0]}: it changes the result of locked check ${id}.`;
    }
    const more = files.length - 1;
    return `Put back ${files[0]} and ${more} more ${more === 1 ? 'file' : 'files'}: they ` +
      `change the result of locked check ${id}.`;
  }

  // binaryText returns the finding of a binary file in a check folder of check id.
  const binaryText = (file, id) => `Remove ${printable(file)}: the review cannot read a ` +
    `binary file beside locked check ${id}.`;

  // configText returns the finding of a file of isTreeConfig beside check id, which the change
  // deletes when deleted is true.
  const configText = (file, id, deleted = false) => `${deleted ? 'Restore' : 'Remove'} ` +
    `${printable(file)}: it changes how git writes the files beside locked check ${id}.`;

  // unreadText returns the finding of a file beside check id that the review copy lacks.
  const unreadText = (file, id) => `Remove ${printable(file)}: the second run cannot copy it ` +
    `for the review of locked check ${id}.`;

  // againOf returns { findings } of the criterion id from the record second, as secondRun
  // returns it, and the checks of the first record, each a finding of a result that differs,
  // of a binary file, of a file that changes how git writes the copy, or of a file that the
  // review copy lacks. It returns { reason } when no check has a finding and the second run
  // has no result of a check: a finding of one check stands when another has no result.
  function againOf(second, firstChecks, id) {
    if (typeof second.not_run === 'string') return { reason: second.not_run };
    const differs = [];
    const binaries = [];
    const configs = [];
    let reason = null;
    for (const check of firstChecks.filter((one) => isObject(one) && one.criterion === id)) {
      const entry = second.checks.find((one) => isObject(one) && one.criterion === id &&
        one.path === check.path);
      const shown = printable(check.path);
      if (!entry) {
        reason = reason || `The second run has no result of locked check \`${shown}\`.`;
        continue;
      }
      const binary = Array.isArray(entry.binary) ? entry.binary : [];
      binaries.push(...binary.map((file) => binaryText(file, id)));
      const config = Array.isArray(entry.tree_config) ? entry.tree_config : [];
      const deleted = Array.isArray(entry.tree_config_deleted) ? entry.tree_config_deleted : [];
      configs.push(...config.map((file) => configText(file, id, deleted.includes(file))));
      const unread = Array.isArray(entry.unread) ? entry.unread : [];
      configs.push(...unread.map((file) => unreadText(file, id)));
      if (entry.ran === false) continue;
      if (entry.install_failed === true) {
        reason = reason || 'The dependencies did not install, so the second run of ' +
          `${id} did not run: read its install log.`;
      } else if (entry.timed_out) {
        reason = reason || `The second run of locked check \`${shown}\` timed out after ` +
          `${entry.seconds} s, so it has no result.`;
      } else if (!['green', 'red'].includes(entry.state) || entry.no_result === true ||
        (Array.isArray(entry.reasons) && String(entry.reasons[0]).startsWith('not run:'))) {
        reason = reason || `The second run of locked check \`${shown}\` did not run, so it ` +
          'has no result.';
      } else if (entry.state !== check.state) {
        differs.push(putBackText(Array.isArray(entry.put_back) ? entry.put_back : [], id));
      }
    }
    const findings = [...differs, ...binaries, ...configs];
    return findings.length || !reason ? { findings } : { reason };
  }

  return { FOLDERS_FILE, layout, dirtyOf, writeReview, clone, makeCopy, firstRun, secondRun,
    linkedRuns, readOf, unproven, manifestOf, lockBases, sourceOf, stepIds, againOf, putBackText,
    binaryText, configText, unreadText, removeCopy, folderOf, printable, brief, fit };
};
