// The second run of the locked checks, which `run locked --second-run` makes and matrix
// reads. A check folder is the folder of a locked file, with its subfolders; the top folder of
// a repository is never one. A folder above is each folder between a check folder and the top
// folder, and the top folder. The second run makes a copy of the checkout in which each file
// of a check folder that the change adds, changes or deletes is as on its base commit, except
// the locked files and the files that a Files cell of the build plan names by their path. The
// base of the run's repository is the lock's commit, and the base of a further repository is
// its commit in qory.start_commits. An untracked file in a check folder is never copied. Every
// locked check then runs once more in the copy, and a check whose result differs between the
// two runs is a finding, as is a binary file that the change adds or changes in a check folder.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const git = require('./git.cjs');

// git's test for a binary file: a NUL byte in the first 8000 bytes of the blob.
const FIRST_FEW_BYTES = 8000;
// The most paths of one call of git checkout.
const CHUNK = 500;
// The file of the folders and the changed files, which the tamper review reads.
const FOLDERS_FILE = path.join('.reports', 'check-folders.json');

// folderOf returns the folder of file, a path below the top folder, ending in /, or '' for the
// top folder.
const folderOf = (file) => {
  const dir = path.posix.dirname(file);
  return dir === '.' ? '' : `${dir}/`;
};

// inFolder reports whether file, a path below the top folder, is in folder or below it.
const inFolder = (folder, file) => folder !== '' && file.startsWith(folder);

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
const fit = (make, text) => make(brief(text, Math.max(12, 100 - [...make('')].length)));

// aboveOf returns each folder between folder and the top folder, and the top folder.
function aboveOf(folder) {
  const out = [];
  for (let at = folderOf(folder.replace(/\/$/, '')); ; at = folderOf(at.replace(/\/$/, ''))) {
    out.push(at);
    if (at === '') return out;
  }
}

module.exports = (lib) => {
  const { Missing, artifactFolder, isObject, writeJson } = lib;

  const short = (commit) => commit.slice(0, 12);

  // descends reports whether the checkout at top has commit and HEAD descends from it.
  const descends = (top, env, commit, head) => Boolean(git.resolve(top, env, commit) && head) &&
    git.git(top, ['merge-base', '--is-ancestor', commit, head], { env }).status === 0;

  // real returns the real path of file, or null when it does not exist.
  const real = (file) => {
    try {
      return fs.realpathSync(file);
    } catch {
      return null;
    }
  };

  // baseOf returns { base, head } of the repository repo, or { problem }: a fix and a cause,
  // whose second line is the reason that matrix gives.
  // shortcut: the base must be a commit of the checkout, and qory does not build the checkout
  // of Verify yet; fetch the base when a checkout of Verify lacks it.
  function baseOf(io, repo, commits) {
    const again = 'then run locked --second-run again';
    if (repo.folder === '') {
      const commit = repo.lockCommit;
      const head = git.head(repo.top, io.env);
      if (typeof commit !== 'string' || !git.resolve(repo.top, io.env, commit)) {
        const shown = typeof commit === 'string' ? short(commit) : 'none';
        return { problem: [`Restore commit ${shown} of the lock in the checkout, ${again}.`,
          `The checkout has no commit ${shown} of the lock, so no check ran a second time.`] };
      }
      if (!descends(repo.top, io.env, commit, head)) {
        return { problem: [`Restore the history of the lock's commit on HEAD, ${again}.`,
          `HEAD does not descend from ${short(commit)}, the lock's commit, so no check ran a ` +
          'second time.'] };
      }
      return { base: commit, head };
    }
    const name = repo.repository;
    if (!commits) {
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
        'a repository.', repo.folder), `The further repository ${name} has no checkout ` +
        `there, so no check ran a second time.`] };
    }
    const entries = commits.filter((one) => real(one.path) === top);
    if (new Set(entries.map((one) => one.commit)).size !== 1) {
      return { problem: [fit((one) => 'Report to a member: inputs.json lists no single start ' +
        `commit of ${one}.`, name),
        `qory.start_commits has ${entries.length ? 'two commits' : 'no entry'} for ` +
        `${repo.folder}, so no check ran a second time.`] };
    }
    const { commit } = entries[0];
    const head = git.head(repo.top, io.env);
    if (!descends(repo.top, io.env, commit, head)) {
      return { problem: [fit((one) => `Restore the history of ${one} on its HEAD, ${again}.`,
        name),
        `HEAD of ${name} does not descend from ${short(commit)}, its start commit, so no ` +
        'check ran a second time.'] };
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
    '--directory'], 'Run locked --second-run in the checkout of the work', { env })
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

  // layout returns the repositories of the lock, each { repository, folder, top, base, head,
  // problem, checkFolders, above, files, putBack }, and writes FOLDERS_FILE.
  // repository is null for the run's repository, whose folder is '', and the path of
  // QORY_RUN_REPOSITORIES for a further repository under .qory/repositories. Each entry of
  // files is { path, status, binary, where, put_back }, with path below the top folder of the
  // repository: where is check for a file in a check folder, and above for a file directly in
  // a folder above. status is A, M, D or T from `git diff --name-status`, untracked, or
  // uncommitted for a tracked file that differs from HEAD. kept is the set of the paths that
  // a Files cell of the build plan names, from the top of the run's repository. resultFile is
  // the Result file of targeted, which is output, not a file of the change.
  function layout(io, { top, lock, commits, kept, resultFile, shown, record }) {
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
      repo.checkFolders = [...new Set([...repo.locked].map(folderOf).filter(Boolean))].sort();
      const above = new Set(['', ...repo.checkFolders.flatMap(aboveOf)]);
      repo.above = [...above].filter((one) => !repo.checkFolders.includes(one)).sort();
      Object.assign(repo, baseOf(io, repo, commits));
      repo.files = [];
      if (repo.problem) continue;
      const inCheck = (file) => repo.checkFolders.some((folder) => inFolder(folder, file));
      const full = (file) => (repo.folder ? `${repo.folder}/${file}` : file);
      const out = git.ok(Missing, repo.top, ['diff', '--no-ext-diff', '--no-textconv',
        '--no-renames', '--name-status', '-z', repo.base, repo.head, '--'],
      'Run locked --second-run in the checkout of the work', { env: io.env }).split('\0');
      for (let at = 0; at + 1 < out.length; at += 2) {
        const status = out[at].charAt(0);
        const file = out[at + 1];
        if (repo.locked.has(file)) continue;
        const where = inCheck(file) ? 'check' : repo.above.includes(folderOf(file)) ? 'above'
          : null;
        if (!where) continue;
        repo.files.push({ path: file, status, where,
          binary: status !== 'D' && isBinary(repo.top, io.env, repo.head, file),
          put_back: where === 'check' && !kept.has(full(file)) });
      }
      // A tracked file of a check folder that differs from HEAD, as in a further repository
      // that no clean test of the record covers, is not in the clone either.
      const listed = new Set(repo.files.map((one) => one.path));
      const edited = git.ok(Missing, repo.top, ['diff', '--no-ext-diff', '--no-textconv',
        '--no-renames', '--name-only', '-z', 'HEAD', '--'],
      'Run locked --second-run in the checkout of the work', { env: io.env }).split('\0');
      for (const file of edited.filter((one) => one && inCheck(one) && !listed.has(one) &&
        !repo.locked.has(one))) {
        repo.files.push({ path: file, status: 'uncommitted', where: 'check', binary: false,
          put_back: true });
      }
      // An untracked file of a check folder is never copied: the copy has none.
      const result = repo.folder === '' && resultFile ? resultFile : '\0';
      for (const entry of untrackedOf(repo.top, io.env)) {
        if (!inCheck(entry)) continue;
        for (const one of without(repo.top, entry, result)) {
          repo.files.push({ path: one, status: 'untracked', where: 'check', binary: false,
            put_back: true });
        }
      }
    }
    writeJson(path.join(artifactFolder(io), FOLDERS_FILE), {
      commit: git.head(top, io.env), lock: lock.number, record,
      repositories: repos.map((repo) => ({
        repository: repo.repository, folder: repo.folder, base: repo.base || null,
        ...(repo.problem ? { problem: repo.problem[1] } : {}),
        check_folders: repo.checkFolders.map(shown), folders_above: repo.above.map(shown),
        files: repo.files.map((one) => ({ ...one, path: shown(one.path) })),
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
  function clone(io, source, target, commit) {
    const fix = 'Run locked --second-run again';
    fs.mkdirSync(target, { recursive: true });
    // The clone reads source by a path, which git counts as the file transport.
    git.ok(Missing, source, ['clone', '-q', '--shared', '--no-checkout', '--', source, target],
      fix, { env: io.env, set: { GIT_ALLOW_PROTOCOL: 'file' } });
    git.ok(Missing, target, ['checkout', '-q', '--detach', commit], fix, { env: io.env });
  }

  // makeCopy writes the copy of the checkout at top to a new folder of the system's temporary
  // folder, and returns that folder. The caller removes it. Each repository is a clone at its
  // HEAD, with each file that putBack lists as on its base: an added file is removed, and the
  // others are checked out from the base. The untracked entries of each repository are copied,
  // such as installed dependencies, except the entries of check folders, the Result file, and
  // the folder .qory, of which only the further repositories count.
  // shortcut: a filter driver of the config of the checkout does not run in the clone, so a
  // file that one writes is in the copy as git stores it; read the config when a run needs it.
  function makeCopy(io, repos, resultFile) {
    const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'qory-second-run-')));
    return { folder, fill: () => {
      const further = repos.filter((repo) => repo.folder !== '').map((repo) => repo.folder);
      for (const repo of repos) {
        const target = path.join(folder, repo.folder);
        clone(io, repo.top, target, repo.head);
        const checked = (rel) => repo.checkFolders.some((one) => rel === one.slice(0, -1) ||
          rel.startsWith(one));
        const below = (rel, one) => one.startsWith(`${rel}/`);
        const decide = (rel) => {
          if (checked(rel)) return 'skip';
          if (repo.checkFolders.some((one) => below(rel, one))) return 'open';
          if (repo.folder !== '') return 'copy';
          if (rel === resultFile || further.some((one) => rel === one)) return 'skip';
          if (rel === '.qory' || rel === '.qory/repositories' ||
            further.some((one) => below(rel, one)) || (resultFile && below(rel, resultFile))) {
            return 'open';
          }
          return git.isQory(rel) && !rel.startsWith('.qory/repositories/') ? 'skip' : 'copy';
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
            ...restore.slice(at, at + CHUNK)], 'Run locked --second-run again', { env: io.env });
        }
      }
    } };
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

  // secondRun returns the newest record of the second run for the lock number on commit,
  // written in the run runId, when it compares the record first, has no uncommitted change and
  // no `changed` list, and has its checks or the reason that none ran, else null.
  function secondRun(root, first, number, commit, runId) {
    const newest = lib.readRecords(root).filter((record) => record.verb === 'run' &&
      record.kind === 'locked' && record.second_run === true && record.run_id === runId &&
      record.lock === number && record.commit === commit).pop();
    if (!newest || typeof first.id !== 'string' || newest.first !== first.id ||
      newest.clean !== true) return null;
    if (Array.isArray(newest.changed) && newest.changed.length) return null;
    return Array.isArray(newest.checks) || typeof newest.not_run === 'string' ? newest : null;
  }

  // putBackText returns the finding of a check whose result differs between the two runs.
  function putBackText(files, id) {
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
  const binaryText = (file, id) => `Remove ${file}, or lock it: the review cannot read a ` +
    `binary file beside locked check ${id}.`;

  // againOf returns { findings } of the criterion id from the record second, as secondRun
  // returns it, and the checks of the first record, each a finding of a result that differs
  // or of a binary file, or { reason } when the second run shows nothing for a check.
  function againOf(second, firstChecks, id) {
    if (typeof second.not_run === 'string') return { reason: second.not_run };
    const findings = [];
    for (const check of firstChecks.filter((one) => isObject(one) && one.criterion === id)) {
      const entry = second.checks.find((one) => isObject(one) && one.criterion === id &&
        one.path === check.path);
      if (!entry) {
        return { reason: `The second run has no result of locked check \`${check.path}\`.` };
      }
      const binary = Array.isArray(entry.binary) ? entry.binary : [];
      findings.push(...binary.map((file) => binaryText(file, id)));
      if (entry.ran === false) continue;
      if (entry.timed_out) {
        return { reason: `The second run of locked check \`${check.path}\` timed out after ` +
          `${entry.seconds} s, so it shows nothing.` };
      }
      if (!['green', 'red'].includes(entry.state) || (Array.isArray(entry.reasons) &&
        String(entry.reasons[0]).startsWith('not run:'))) {
        return { reason: `The second run of locked check \`${check.path}\` did not run, so ` +
          'it shows nothing.' };
      }
      if (entry.state !== check.state) {
        findings.unshift(putBackText(Array.isArray(entry.put_back) ? entry.put_back : [], id));
      }
    }
    return { findings };
  }

  return { FOLDERS_FILE, layout, makeCopy, firstRun, secondRun, againOf, putBackText,
    binaryText, inFolder, folderOf, brief, fit };
};
