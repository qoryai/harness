// Tests of the verb files of the checks script, which writes .reports/changed-files.json from
// the base and head of the change. scripts/check.sh runs them. The check
// of the walkthrough that reads the record is tested in scripts/build-verify.test.js.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const MODULES = path.join(__dirname, '../modules');
const { main } = require(path.join(MODULES, 'core/skills/running-a-workflow/checks.cjs'));
const { watch } = require('./first-line.js');
const { shSpawn } = require('./sh-fakes.js');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'walkthrough-test-')));
// viaSh starts each fake program in tmp through /bin/sh; see scripts/sh-fakes.js.
const viaSh = shSpawn(tmp);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

let folders = 0;
const next = (name) => path.join(tmp, `${name}-${++folders}`);
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof text === 'string' || Buffer.isBuffer(text) ? text
    : `${JSON.stringify(text, null, 2)}\n`);
};

// layout returns the core folder of a plugin whose modules folder links core and
// software-factory, so that the registry loads the real checks. With inputs, the folder is in a
// harness home with that inputs.json.
function layout(inputs) {
  const modules = path.join(next('home'), 'modules');
  fs.mkdirSync(modules, { recursive: true });
  for (const name of ['core', 'software-factory']) {
    fs.symlinkSync(path.join(MODULES, name), path.join(modules, name));
  }
  if (inputs) write(path.join(modules, '..', 'inputs.json'), inputs);
  return path.join(modules, 'core');
}

const lines = (count, word = 'line') => Array.from({ length: count }, (_, at) => `${word} ${at}\n`)
  .join('');

// work returns { dir, store, bin, base, head, plugin }: a checkout with a base commit and a
// head commit. change, a function of the checkout folder, makes the head commit.
// stub, when set, is the body of a sh function stub(), which a wrapper of git calls with the
// arguments of git: it returns 0 when it has answered the call, exits to fail it, and returns
// 1 to let the real git run. inputs is a function of the base commit that returns the
// inputs.json of the harness home, or null for a home with none.
function work({ change, attributes = '', stub, inputs = ofBranch } = {}) {
  const dir = next('work');
  fs.mkdirSync(dir, { recursive: true });
  const git = (...args) => childProcess.execFileSync('git', ['-C', dir, ...args],
    { encoding: 'utf8' }).trim();
  const commit = (message, staged = false) => {
    if (!staged) git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty',
      '-m', message);
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  write(path.join(dir, 'a.txt'), lines(10));
  write(path.join(dir, 'old/name.txt'), lines(20, 'move'));
  write(path.join(dir, 'del.txt'), lines(5, 'gone'));
  write(path.join(dir, '.gitattributes'), `gen.lock linguist-generated\n${attributes}`);
  const base = commit('base');
  // A change that stages its own files, and returns true, is committed as it is.
  const head = commit('head', change(dir) === true);
  const bin = next('bin');
  fs.mkdirSync(bin);
  if (stub) {
    const real = childProcess.execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
    fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh
stub() {
${stub}
}
stub "$@" && exit 0
exec ${real} "$@"
`, { mode: 0o755 });
  }
  const store = path.join(dir, '.qory', 'artifacts');
  fs.mkdirSync(store, { recursive: true });
  return { dir, store, bin, base, head, plugin: layout(inputs(base)) };
}

function files(wk) {
  let out = '';
  let err = '';
  const first = watch();
  const status = main(['files'], {
    out: { write: (chunk) => { out += chunk; } },
    err: { write: (chunk) => { err += chunk; } },
    plugin: wk.plugin,
    cwd: wk.dir,
    artifacts: [wk.store],
    env: { PATH: `${wk.bin}:${process.env.PATH}`, HOME: process.env.HOME,
      QORY_RUN_ID: 'run_1' },
    firstLine: first.firstLine,
    spawn: viaSh,
  });
  first.check(status, err);
  return { status, out, err, lines: out.split('\n').filter(Boolean) };
}

const record = (wk) => JSON.parse(fs.readFileSync(path.join(wk.store, '.reports',
  'changed-files.json'), 'utf8'));
const byPath = (doc) => Object.fromEntries(doc.files.map((one) => [one.path, one]));

// The change of most tests: a modified file, a new file, a deleted file, a file moved with no
// edit, a binary file, a generated file and a file under .qory.
function everything(dir) {
  write(path.join(dir, 'a.txt'), `${lines(10).split('\n').slice(0, 8).join('\n')}\nnew 1\nnew 2\n`);
  write(path.join(dir, 'b.txt'), lines(3, 'added'));
  fs.rmSync(path.join(dir, 'del.txt'));
  fs.mkdirSync(path.join(dir, 'new'));
  fs.renameSync(path.join(dir, 'old/name.txt'), path.join(dir, 'new/name.txt'));
  write(path.join(dir, 'bin.dat'), Buffer.from([0, 1, 2, 0, 255, 254, 0, 9]));
  write(path.join(dir, 'gen.lock'), 'lock\n');
  write(path.join(dir, 'with space.txt'), 'x\n');
  write(path.join(dir, '.qory/note.txt'), 'kept out\n');
}

test('files: writes the added, changed, deleted, moved, binary and generated files', () => {
  const wk = work({ change: everything });
  const got = files(wk);
  assert.equal(got.status, 0, got.out + got.err);
  assert.match(got.lines.at(-1), /^Wrote \.reports\/changed-files\.json for [0-9a-f]{12}: 7 files, /);
  const doc = record(wk);
  assert.deepEqual(Object.keys(doc), ['base', 'head', 'changed_lines', 'files']);
  assert.equal(doc.base, wk.base);
  assert.equal(doc.head, wk.head);
  const by = byPath(doc);
  assert.deepEqual(Object.keys(by).sort(), ['a.txt', 'b.txt', 'bin.dat', 'del.txt', 'gen.lock',
    'new/name.txt', 'with space.txt']);
  assert.deepEqual(by['a.txt'], { path: 'a.txt', status: 'M', old_path: null, similarity: null,
    binary: false, added: 2, deleted: 2, generated: false });
  assert.deepEqual(by['b.txt'], { path: 'b.txt', status: 'A', old_path: null, similarity: null,
    binary: false, added: 3, deleted: 0, generated: false });
  assert.deepEqual(by['del.txt'], { path: 'del.txt', status: 'D', old_path: null,
    similarity: null, binary: false, added: 0, deleted: 5, generated: false });
  assert.deepEqual(by['new/name.txt'], { path: 'new/name.txt', status: 'R',
    old_path: 'old/name.txt', similarity: 100, binary: false, added: 0, deleted: 0,
    generated: false });
  assert.deepEqual(by['bin.dat'], { path: 'bin.dat', status: 'A', old_path: null,
    similarity: null, binary: true, added: 0, deleted: 0, generated: false });
  assert.equal(by['gen.lock'].generated, true);
  assert.equal(by['with space.txt'].status, 'A');
  // The total counts each added and deleted line, and no line of a binary file.
  assert.equal(doc.changed_lines, 2 + 2 + 3 + 5 + 1 + 1);
});

test('files: a moved submodule with ignore = all in .gitmodules is listed', () => {
  const wk = work({ change: (dir) => {
    const git = (...args) => childProcess.execFileSync('git', ['-C', dir, ...args]);
    write(path.join(dir, '.gitmodules'), '[submodule "sub"]\n\tpath = sub\n' +
      '\turl = https://example.com/sub.git\n\tignore = all\n');
    git('add', '.gitmodules');
    git('update-index', '--add', '--cacheinfo', `160000,${'1'.repeat(40)},sub`);
    return true;
  } });
  assert.equal(files(wk).status, 0);
  assert.deepEqual(Object.keys(byPath(record(wk))).sort(), ['.gitmodules', 'sub']);
});

test('files: a moved file with an edit has a similarity below 100', () => {
  const wk = work({ change: (dir) => {
    fs.mkdirSync(path.join(dir, 'new'));
    fs.renameSync(path.join(dir, 'old/name.txt'), path.join(dir, 'new/name.txt'));
    fs.appendFileSync(path.join(dir, 'new/name.txt'), 'one more\n');
  } });
  assert.equal(files(wk).status, 0);
  const [one] = record(wk).files.filter((file) => file.status === 'R');
  assert.equal(one.old_path, 'old/name.txt');
  assert.ok(one.similarity > 50 && one.similarity < 100, String(one.similarity));
  assert.equal(one.added, 1);
});

test('files: a file is generated by the .gitattributes of head, not of the working folder', () => {
  const wk = work({ change: (dir) => {
    write(path.join(dir, 'a.txt'), 'changed\n');
    write(path.join(dir, 'generated/out.js'), 'x\n');
    write(path.join(dir, '.gitattributes'), 'gen.lock linguist-generated\n' +
      'generated/** linguist-generated=true\na.txt -linguist-generated\n');
  } });
  // The working folder marks a.txt afterwards: the commit decides.
  write(path.join(wk.dir, '.gitattributes'), 'a.txt linguist-generated\n');
  assert.equal(files(wk).status, 0);
  const by = byPath(record(wk));
  assert.equal(by['generated/out.js'].generated, true);
  assert.equal(by['a.txt'].generated, false);
});

// takenIn returns the inputs.json of a run of a work item taken in from a change request, whose
// branch starts at base. entry and more replace members of the change request and of qory.
const takenIn = (base, entry = {}, more = {}) => ({ qory: { run_id: 'run_1',
  harness_extensions: {}, start_commits: [], start_artifacts: '', branch_base: { commit: base,
    tree: 'b'.repeat(40) }, change_requests: [{ name: 'orders-12-0a1b2c3d', folder: '.',
    collection: 'example/orders', ref: '12', why: 'source', write_path: 'export-orders',
    base_ref: 'main', ...entry }], ...more } });

test('files: the change of a taken-in item is from the base of its change request to HEAD', () => {
  const ok = (dir) => write(path.join(dir, 'a.txt'), 'changed\n');
  const wk = work({ change: ok, inputs: (base) => takenIn(base) });
  const got = files(wk);
  assert.equal(got.status, 0, got.out + got.err);
  assert.deepEqual([record(wk).base, record(wk).head], [wk.base, wk.head]);
  assert.deepEqual(Object.keys(byPath(record(wk))), ['a.txt']);
  // Two commits with no history in common, as in a checkout of depth 1: no merge base is there.
  const shallow = work({ change: ok, inputs: (base) => takenIn(base) });
  const tree = childProcess.execFileSync('git', ['-C', shallow.dir, 'rev-parse', 'HEAD^{tree}'],
    { encoding: 'utf8' }).trim();
  const alone = childProcess.execFileSync('git', ['-C', shallow.dir, '-c', 'user.name=t', '-c',
    'user.email=t@example.com', 'commit-tree', tree, '-m', 'alone'], { encoding: 'utf8' }).trim();
  childProcess.execFileSync('git', ['-C', shallow.dir, 'reset', '-q', '--hard', alone]);
  assert.equal(files(shallow).status, 0);
  assert.deepEqual([record(shallow).base, record(shallow).head], [shallow.base, alone]);
});

// gitIn runs git in dir. commitIn commits every file of dir, and returns the id.
const gitIn = (dir, ...args) => childProcess.execFileSync('git', ['-C', dir, '-c',
  'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8' }).trim();
const commitIn = (dir, message) => {
  gitIn(dir, 'add', '-A');
  gitIn(dir, 'commit', '-q', '-m', message);
  return gitIn(dir, 'rev-parse', 'HEAD');
};
// ofBranch returns the inputs.json of a run whose work branch was cut at base, with no change
// request, as in a run after Build.
const ofBranch = (base) => takenIn(base, {}, { change_requests: undefined });

test('files: after two Build runs, the list has the files of both', () => {
  const wk = work({ change: (dir) => {
    write(path.join(dir, 'first.txt'), 'one\n');
    commitIn(dir, 'first run');
    write(path.join(dir, 'second.txt'), 'two\n');
  } });
  const got = files(wk);
  assert.equal(got.status, 0, got.out + got.err);
  assert.deepEqual([record(wk).base, record(wk).head], [wk.base, wk.head]);
  assert.deepEqual(Object.keys(byPath(record(wk))), ['first.txt', 'second.txt']);
});

test('files: a merge of the base brings no file of the base', () => {
  // The first Build run, a commit of the base, its merge into the work branch, and a second
  // Build run. qory moves branch_base to the merged commit.
  let ofBase;
  const wk = work({ change: (dir) => {
    const cut = gitIn(dir, 'rev-parse', 'HEAD');
    write(path.join(dir, 'first.txt'), 'one\n');
    const first = commitIn(dir, 'first run');
    gitIn(dir, 'checkout', '-q', '--detach', cut);
    write(path.join(dir, 'of-base.txt'), 'base\n');
    ofBase = commitIn(dir, 'base moves');
    gitIn(dir, 'checkout', '-q', '--detach', first);
    gitIn(dir, 'merge', '-q', '--no-ff', '-m', 'merge', ofBase);
    write(path.join(dir, 'second.txt'), 'two\n');
  }, inputs: () => ofBranch(ofBase) });
  const got = files(wk);
  assert.equal(got.status, 0, got.out + got.err);
  assert.deepEqual([record(wk).base, record(wk).head], [ofBase, wk.head]);
  assert.deepEqual(Object.keys(byPath(record(wk))), ['first.txt', 'second.txt']);
});

test('files: no branch_base, no commit of it in the checkout, or no run is a refusal', () => {
  const refuses = (inputs, line) => {
    const wk = work({ change: (dir) => write(path.join(dir, 'a.txt'), 'changed\n'), inputs });
    const got = files(wk);
    assert.equal(got.status, 3, got.out + got.err);
    assert.equal(got.lines[0], line);
    assert.ok(!fs.existsSync(path.join(wk.store, '.reports', 'changed-files.json')));
  };
  // The first words are those that step 1 of "The walkthrough" of Verify reads.
  const none = 'Write no walkthrough: the change has no known start commit.';
  refuses((base) => takenIn(base, {}, { branch_base: undefined }), none);
  refuses((base) => takenIn(base, {}, { branch_base: undefined, change_requests: undefined }),
    none);
  refuses(() => ofBranch('a'.repeat(40)),
    'Give the checkout the base commit aaaaaaaaaaaa, then run files again.');
  refuses(() => null, 'Run files in a run that Qory Apiary dispatched: this run has no ' +
    'inputs from Qory Apiary.');
});

// FOLDER is the name of the folder of a change request other than the working folder, and
// OTHER that folder.
const FOLDER = 'web-12-1a2b3c4d';
const OTHER = `.qory/change-requests/${FOLDER}`;

// another makes OTHER in wk a git checkout with a base commit and a head commit, which
// change, a function of the folder, makes, and returns { base, head }.
function another(wk, change) {
  const dir = path.join(wk.dir, OTHER);
  fs.mkdirSync(dir, { recursive: true });
  const git = (...args) => childProcess.execFileSync('git', ['-C', dir, ...args],
    { encoding: 'utf8' }).trim();
  const commit = (message) => {
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty',
      '-m', message);
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  write(path.join(dir, 'a.txt'), lines(4));
  write(path.join(dir, 'old.txt'), lines(20, 'move'));
  write(path.join(dir, '.gitattributes'), 'gen/** linguist-generated\n');
  const base = commit('base');
  change(dir);
  return { base, head: commit('head') };
}

// named returns the inputs.json of a run whose work branch was cut at base and whose working
// folder has no change request, with entries, each an entry of qory.change_requests.
const named = (base, ...entries) => ({ qory: { run_id: 'run_1', harness_extensions: {},
  start_commits: [], start_artifacts: '', branch_base: { commit: base, tree: 'b'.repeat(40) },
  change_requests: entries.map((entry, at) => ({
    name: FOLDER, folder: OTHER, collection: 'example/web', ref: String(12 + at), why: 'named',
    write_path: 'fix-cart', ...entry })) } });
const homeOf = (wk) => path.join(wk.plugin, '..', '..', 'inputs.json');

test('files: a change in another folder of the run is listed with the name of its folder', () => {
  // The working folder and the other folder each change a.txt: the same path is two files.
  const wk = work({ change: (dir) => write(path.join(dir, 'a.txt'), 'changed\n'),
    inputs: (base) => named(base, {}) });
  const other = another(wk, (dir) => {
    write(path.join(dir, 'a.txt'), `${lines(4)}one more\n`);
    fs.renameSync(path.join(dir, 'old.txt'), path.join(dir, 'new.txt'));
    write(path.join(dir, 'gen/out.js'), 'x\n');
  });
  // Two change requests of one branch share the folder, which is listed once.
  const cut = { commit: other.base, tree: 'b'.repeat(40) };
  write(homeOf(wk), named(wk.base, { branch_base: cut }, { branch_base: cut }));
  const got = files(wk);
  assert.equal(got.status, 0, got.out + got.err);
  const doc = record(wk);
  assert.deepEqual(Object.keys(doc), ['base', 'head', 'changed_lines', 'files', 'folders']);
  assert.deepEqual(doc.folders, [{ name: FOLDER, folder: OTHER, base: other.base,
    head: other.head }]);
  assert.deepEqual([doc.base, doc.head], [wk.base, wk.head]);
  const by = byPath(doc);
  assert.deepEqual(Object.keys(by), ['a.txt', `${FOLDER}: a.txt`, `${FOLDER}: gen/out.js`,
    `${FOLDER}: new.txt`]);
  assert.deepEqual(by[`${FOLDER}: a.txt`], { path: `${FOLDER}: a.txt`, status: 'M',
    old_path: null, similarity: null, binary: false, added: 1, deleted: 0, generated: false });
  assert.equal(by[`${FOLDER}: new.txt`].old_path, `${FOLDER}: old.txt`);
  // The .gitattributes of that folder marks its generated files.
  assert.equal(by[`${FOLDER}: gen/out.js`].generated, true);
  // changed_lines counts every folder: 10 deleted and 1 added in the working folder, 2 there.
  assert.equal(doc.changed_lines, 10 + 1 + 1 + 1);
  assert.match(got.lines.at(-1), /: 4 files, 13 changed lines\.$/);
});

test('files: another folder with no base, no commit, or no checkout at its top stops', () => {
  const refuses = (setup, line, cause) => {
    const wk = work({ change: (dir) => write(path.join(dir, 'a.txt'), 'changed\n'),
      inputs: (base) => named(base, {}) });
    setup(wk);
    const got = files(wk);
    assert.equal(got.status, 3, got.out + got.err);
    assert.equal(got.lines[0], line);
    if (cause) assert.equal(got.lines[1].trim(), cause);
    assert.ok(!fs.existsSync(path.join(wk.store, '.reports', 'changed-files.json')));
  };
  const ok = (dir) => write(path.join(dir, 'a.txt'), 'x\n');
  refuses((wk) => another(wk, ok),
    'Write no walkthrough: the change request has no known start commit.',
    `The entry of ${OTHER} in qory.change_requests has no branch_base: the branch meets its ` +
    'base branch at no commit or at several, or qory could not read where.');
  refuses((wk) => {
    another(wk, ok);
    write(homeOf(wk), named(wk.base, { branch_base: { commit: 'a'.repeat(40),
      tree: 'b'.repeat(40) } }));
  }, `Give ${OTHER} the base commit aaaaaaaaaaaa, then run files again.`);
  refuses((wk) => {
    fs.mkdirSync(path.join(wk.dir, OTHER), { recursive: true });
    childProcess.execFileSync('git', ['-C', path.join(wk.dir, OTHER), 'init', '-q']);
    write(homeOf(wk), named(wk.base, { branch_base: { commit: wk.base, tree: 'b'.repeat(40) } }));
  }, 'Start the run again from the work item.', `The checkout ${OTHER} has no commit.`);
  // A plain folder, where git would read the working folder: no diff of it under the name.
  refuses((wk) => {
    fs.mkdirSync(path.join(wk.dir, OTHER), { recursive: true });
    write(homeOf(wk), named(wk.base, { branch_base: { commit: wk.base, tree: 'b'.repeat(40) } }));
  }, 'Start the run again from the work item.',
  `${OTHER} is not the top folder of a git checkout.`);
  // A link to a checkout elsewhere is no folder of the run either.
  refuses((wk) => {
    const away = work({ change: ok });
    fs.mkdirSync(path.dirname(path.join(wk.dir, OTHER)), { recursive: true });
    fs.symlinkSync(away.dir, path.join(wk.dir, OTHER));
    write(homeOf(wk), named(wk.base, { branch_base: { commit: away.base, tree: 'b'.repeat(40) } }));
  }, 'Start the run again from the work item.',
  `${OTHER} is not the top folder of a git checkout.`);
  // A folder that qory does not write, such as one outside .qory/change-requests.
  refuses((wk) => write(homeOf(wk), named(wk.base, { folder: '../elsewhere' })),
    'Start the run again with qory, which writes inputs.json: the run\'s lists cannot be read.',
    'an entry of qory.change_requests has a folder other than . and .qory/change-requests/' +
    '<name>, so the start of the run is unknown.');
});

test('files: a file under .qory is left out, and an unchanged range has no file', () => {
  const wk = work({ change: (dir) => write(path.join(dir, '.qory/note.txt'), 'x\n') });
  assert.equal(files(wk).status, 0);
  assert.deepEqual(record(wk).files, []);
  assert.equal(record(wk).changed_lines, 0);
});

test('files: a file with a line break or a leading "-" in its path, and a type change', () => {
  const wk = work({ change: (dir) => {
    write(path.join(dir, 'two\nlines.txt'), 'x\n');
    write(path.join(dir, '-dash.txt'), 'y\n');
    write(path.join(dir, 'sub/--flag'), 'z\n');
    // a.txt becomes a link: git reports the type change T, which the record keeps as M.
    fs.rmSync(path.join(dir, 'a.txt'));
    fs.symlinkSync('b.txt', path.join(dir, 'a.txt'));
    write(path.join(dir, 'b.txt'), 'target\n');
  } });
  const got = files(wk);
  assert.equal(got.status, 0, got.out + got.err);
  const by = byPath(record(wk));
  assert.deepEqual(Object.keys(by).sort(), ['-dash.txt', 'a.txt', 'b.txt', 'sub/--flag',
    'two\nlines.txt']);
  assert.equal(by['two\nlines.txt'].status, 'A');
  assert.equal(by['-dash.txt'].status, 'A');
  assert.equal(by['sub/--flag'].added, 1);
  assert.equal(by['a.txt'].status, 'M');
});

test('files: a path that is no UTF-8 text is refused', () => {
  const wk = work({ change: (dir) => {
    // The index gets a path with the byte 0xff, which a file system of a test host may refuse.
    const blob = childProcess.execFileSync('git', ['-C', dir, 'hash-object', '-w', '--stdin'],
      { input: 'x\n', encoding: 'utf8' }).trim();
    childProcess.execFileSync('git', ['-C', dir, 'update-index', '-z', '--add', '--index-info'],
      { input: Buffer.concat([Buffer.from(`100644 ${blob}\t`),
        Buffer.from([0x62, 0xff, 0x2e, 0x74, 0])]) });
    return true;
  } });
  const got = files(wk);
  assert.equal(got.status, 3, got.out + got.err);
  assert.equal(got.lines[0], 'Rename the file whose path is not UTF-8 text, then run files again.');
  assert.match(got.lines[1], /^ {2}The path is not valid UTF-8, so it cannot be written to the JSON file\./);
  assert.ok(!fs.existsSync(path.join(wk.store, '.reports', 'changed-files.json')));
});

test('files: git older than 2.40 gets the install fix, and another check-attr failure does not', () => {
  const change = (dir) => write(path.join(dir, 'a.txt'), 'changed\n');
  const old = work({ change, stub: `  case " $* " in *" version "*) echo 'git version 2.39.5'; return 0;;
  esac
  return 1` });
  const got = files(old);
  assert.equal(got.status, 3, got.out + got.err);
  assert.equal(got.lines[0], 'Install git 2.40 or later, then run files again.');
  assert.match(got.lines[1], /2\.39/);
  // Git 2.40 passes the guard, then a failing check-attr is no version failure.
  const broken = work({ change, stub: `  case " $* " in
    *" version "*) echo 'git version 2.40.0'; return 0;;
    *" check-attr "*) echo 'fatal: bad attributes' >&2; exit 128;;
  esac
  return 1` });
  const failed = files(broken);
  assert.equal(failed.status, 3, failed.out + failed.err);
  assert.equal(failed.lines[0], 'Run files again.');
  assert.doesNotMatch(failed.out, /Install git/);
  assert.ok(!fs.existsSync(path.join(broken.store, '.reports', 'changed-files.json')));
});

// ---- The agents and the skills ---------------------------------------------------------------

const FACTORY = path.join(MODULES, 'software-factory');
const read = (...parts) => fs.readFileSync(path.join(FACTORY, ...parts), 'utf8');

test('the agents of the walkthrough have their tier, tools, guardrails and stops', () => {
  // The writer lists the two files that it writes, which the tool guard holds it to, and the
  // reviewer lists none: it writes only its report file.
  const cases = {
    'walkthrough-writer': ['balanced', 'Read, Grep, Glob, Skill, Write, Edit',
      'writes: \\[walkthrough.md, look-at.json\\]'],
    'walkthrough-reviewer': ['thinking', 'Read, Grep, Glob, Skill, Write', 'writes: \\[\\]'] };
  for (const [name, [tier, tools, writes]] of Object.entries(cases)) {
    const text = read('agents', `${name}.md`);
    assert.match(text, new RegExp(`^---\\nname: ${name}\\n`));
    assert.match(text, new RegExp(`\\ntools: ${tools}\\nmodel: \\$\\{qory:${tier}\\}\\n` +
      `${writes ? `${writes}\\n` : ''}---\\n`));
    for (const heading of ['## Guardrails', '## Stop conditions', '## Expected output']) {
      assert.ok(text.includes(`\n${heading}\n`), `${name}: ${heading}`);
    }
    assert.doesNotMatch(text, /\$\{qory:skills\/(?:running-a|workflow-)/, name);
  }
  assert.ok(read('agents', 'walkthrough-writer.md').includes('Tool exception: Write, because'));
});

test('the agents of the walkthrough read the criteria that the verification checked', () => {
  // Catches: an agent that reads the newest criteria, while the verification judged the
  // version that matrix wrote as criteria_version, so the rows name a newer version.
  for (const name of ['walkthrough-writer', 'walkthrough-reviewer']) {
    const text = read('agents', `${name}.md`).replace(/\s+/g, ' ');
    assert.ok(text.includes('the acceptance criteria that the verification checked: ' +
      '`<start>/acceptance-criteria/<name>/v<N>/acceptance-criteria.json`. `<N>` is ' +
      '`criteria_version` of the draft `verification.json`. `<start>` is the folder in ' +
      '`qory.start_artifacts` of the input file, or the artifact folder when that member is ' +
      '`""`. In `<start>/index.json`, take the entries of `acceptance-criteria` that have an ' +
      '`approved_version` and are not withdrawn: the version with the largest `number`, of ' +
      'those with no `cancelled` set to `true`, has no `withdrawn` set to `true`. Of them, ' +
      'take the entry whose `name` is `main`, missing or empty, else the one entry. ' +
      '`<name>` is its `name`, or `main` when it has none.'), name);
    assert.doesNotMatch(text, /newest `acceptance-criteria`/, name);
  }
});

test('the agents and skills of the walkthrough cover every folder of the run', () => {
  // Catches: a writer or reviewer that reads one diff, or the files of the working folder
  // alone, and a source of another folder that the skills do not state.
  const flat = (...parts) => read(...parts).replace(/\s+/g, ' ');
  for (const name of ['walkthrough-writer', 'walkthrough-reviewer']) {
    const text = flat('agents', `${name}.md`);
    assert.ok(text.includes('When the run changed other folders, the prompt has one more line ' +
      'for each, `<name>: <path>`: the path of the diff of the folder ' +
      '`.qory/change-requests/<name>` of the working folder. A file of that folder is `<name>: ' +
      '<path>` in the list of the changed files, and you read it at ' +
      '`.qory/change-requests/<name>/<path>`.'), name);
  }
  const writing = flat('skills', 'writing-walkthroughs', 'SKILL.md');
  for (const words of ['lists each file of such a folder as `<name>: <path>`',
    'Write each source in that folder as `` `<name>: <path>:<line>` ``, also in `Shown by`, but ' +
      '`:<line>` on the line of that file.',
    'The same path in two folders is two files.',
    'the diff of each folder', 'against the file at the commit of its folder']) {
    assert.ok(writing.includes(words), words);
  }
  const checking = flat('skills', 'checking-walkthroughs', 'SKILL.md');
  for (const words of ['Each file line against the diff of its folder',
    'or at the `head` of its folder in `folders`']) {
    assert.ok(checking.includes(words), words);
  }
});

test('the agents and skills of the walkthrough say what to look at, and from what', () => {
  const flat = (...parts) => read(...parts).replace(/\s+/g, ' ');
  for (const name of ['walkthrough-writer', 'walkthrough-reviewer']) {
    // Catches: an agent that does not read what Build left out or what a person answered, or
    // that looks for them under the name of the criteria.
    const text = flat('agents', `${name}.md`);
    for (const words of ['For `look-at.json`, read also each of these files that `<start>/index.json` ' +
      'lists. Here `<name>` and `<N>` are the `name` and `newest_version` of its entry there:',
    '- `<start>/build-report/<name>/v<N>/build-report.md`: the section that starts with ' +
      '`## Left out`, and `## Changed pages with no picture`, each when it has one.',
    '- `<start>/pull-request/<name>/v<N>/pull-request.json`: `text`,',
    '- `<start>/questions/<name>/v<N>/questions.json`: what a person answered.']) {
      assert.ok(text.includes(words), `${name}: ${words}`);
    }
    assert.doesNotMatch(text, /build-ledger/, name);
  }
  // Catches: a reviewer that does not load the list of what belongs in.
  assert.ok(flat('agents', 'walkthrough-reviewer.md').includes(
    '- ${qory:skills/writing-walkthroughs}, before you check `look-at.json`: "What to look at".'));
  assert.ok(flat('agents', 'walkthrough-writer.md').includes('You write two files at the top ' +
    'of the artifact folder, `walkthrough.md` and `look-at.json`,'));
  const writing = flat('skills', 'writing-walkthroughs', 'SKILL.md');
  // The numbers are those of the schema, which look-at checks.
  const { maxItems, items } = JSON.parse(read('skills', 'running-a-software-workflow',
    'schemas', 'verification.schema.json')).properties.look_at;
  for (const words of [
    `a JSON list of at most ${maxItems} sentences, the most important first, or \`[]\` when ` +
      'there is nothing. Each states, as a fact, a choice that the person who accepts the work ' +
      'may want otherwise, or a risk, such as a part that is left out or not tested, or a page ' +
      'that nobody looked at.',
    // Catches: a list that tells the person to check the work.
    'Never write a task for the person, such as "Confirm ..." or "Review ...".',
    `on one line, in ${items.minLength} to ${items.maxLength} characters and at most 25 words.`,
    'no file path, command, check name or run number. Write "accept the work", not "merge".',
    // Catches: an agreed switch that nobody reads about at Verify.
    'When something that the work asked for stays off or hidden after the merge, the first ' +
      'sentence says so and what turns it on, also when a member agreed or a criterion shows ' +
      'it: "Visitors still do not get the cart: it stays off on the live site until a change ' +
      'in the code turns it on."',
    `there are at most ${maxItems} in all, and one of yours always fits.`,
    // Catches: a sentence on a point that a person settled, on a part that is built, or on the
    // result of an internal check of the run.
    'Leave out each criterion, whatever its state, the sensitive areas, which Qory Apiary shows, ' +
      'what a person already answered, the result of lint, types, build or tests, and each ' +
      'item of a section that starts with `## Left out` that a later step built or fixed.',
    // Catches: a list without a risk for the users.
    'Leave out what only the agent that fixes the code acts on, unless it affects the release ' +
      'or the users, such as "Orders placed during the release are not counted."',
    // Catches: a removal that takes out a true sentence for its style.
    'At the removal, replace a sentence with its Fix, word for word, when each finding on it ' +
      'has the mark `sentence`. Otherwise, in `look-at.json`, only remove: what the check ' +
      'script finds, and each sentence that a finding shows to be false, unchecked or of no ' +
      'help to the person.']) {
    assert.ok(writing.includes(words), words);
  }
  const checking = flat('skills', 'checking-walkthroughs', 'SKILL.md');
  for (const words of ['each sentence is true, helps the person decide, repeats no other and ' +
    'follows "What to look at" of ${qory:skills/writing-walkthroughs}, and no important choice ' +
    'or risk is missing. A task for the person is a finding, and a criterion is no missing ' +
    'point.',
  'When the diff keeps something that the work asked for off or hidden, the first sentence ' +
    'says so and what turns it on, also when a member agreed.',
  // Catches: a review that ends with `clean` and a sentence that nobody checked.
  'A sentence that you cannot check is a finding, not `Unverified:`.',
  // Catches: a finding whose Fix the session cannot put in place, and two new sentences for
  // one, of which only one can be put in.
  'A finding marked `sentence`, in either file, names the file and quotes the whole sentence, ' +
    'and its Fix is the whole new sentence and nothing else. Findings with this mark on one ' +
    'sentence have the same Fix.']) {
    assert.ok(checking.includes(words), words);
  }
});

test('round 2 changes and reviews only the lines that the findings concern', () => {
  const flat = (...parts) => read(...parts).replace(/\s+/g, ' ');
  // Catches: a writer that writes both files again for one finding.
  assert.ok(flat('agents', 'walkthrough-writer.md').includes(
    'change only the lines that the findings concern.'));
  assert.ok(flat('skills', 'writing-walkthroughs', 'SKILL.md').includes('In round 2 and at the ' +
    'removal, change only the lines that the findings concern, with Edit or, on Codex, ' +
    '`apply_patch`, and write no whole file again.'));
  // Catches: a second review that reads the whole change again.
  assert.ok(flat('agents', 'walkthrough-reviewer.md').includes('With a line "Changed ' +
    'lines: <path>" in the prompt, read that file and the drafts, do "The second review" of ' +
    '`checking-walkthroughs`,'));
  const checking = flat('skills', 'checking-walkthroughs', 'SKILL.md');
  assert.ok(checking.includes('With a line "Changed lines: <path>" in the prompt, check only ' +
    'that each finding of round 1 is fixed, and that each changed line in that file is true ' +
    'and follows this skill.'));
  assert.ok(checking.includes('Report a finding that is still open, and nothing else on an ' +
    'unchanged line.'));
});

test('the skills of the walkthrough state the layout, and the check has no group limit', () => {
  const writing = read('skills', 'writing-walkthroughs', 'SKILL.md');
  const checking = read('skills', 'checking-walkthroughs', 'SKILL.md');
  for (const heading of ['What and why', 'Changes, in <order rule>', 'Criteria',
    'Risk on merge', 'Not checked']) assert.ok(writing.includes(`## ${heading}`), heading);
  assert.ok(!checking.includes('at most 7 '), 'limits');
  // The check reads no list of changed files, so no shortcut names one.
  assert.ok(!writing.includes('shortcut: the push check reads'));
  assert.ok(writing.includes('Nothing.'));
  // The sample has the form that the skill lists: the path of a file once, and the times of a
  // criterion in the film.
  const flat = writing.replace(/\s+/g, ' ');
  for (const words of ['what changed in it. `:17` ``. `:17` counts only for the file that the ' +
    'line starts with; write another file as `path:line`.',
  'one table with the columns `Criterion`, `Changes` and `In the film`',
  'With no film, leave out the column `In the film`.', 'Say each fact once',
  'in minutes and seconds, rounded down: 72.4 is `1:12`.',
  'or `AC-1` alone when the film does not show it.']) assert.ok(flat.includes(words), words);
  assert.ok(!writing.includes('matrix row'));
  // Catches: a review round for the length of a few words.
  assert.ok(checking.replace(/\s+/g, ' ').includes('A fact that is said twice, and the length ' +
    'of the words for a criterion, are no finding.'));
});

test('the skills and agents say what happens to a claim or a file that still fails after the removal', () => {
  const flat = (...parts) => read(...parts).replace(/\s+/g, ' ');
  const skills = [flat('skills', 'writing-walkthroughs', 'SKILL.md'),
    flat('skills', 'checking-walkthroughs', 'SKILL.md')];
  for (const text of skills) {
    // Verify's run has no outbox, so no check reads a file at its end: the session pushes no
    // walkthrough that is red, and the run ends as it would have without one.
    assert.match(text, /pushes no walkthrough/);
    assert.ok(text.includes('the run ends as it would have ended without the walkthrough'));
    assert.doesNotMatch(text, /outputs_invalid|removes `walkthrough\.md`|before the run ends/);
  }
  for (const text of skills) {
    assert.match(text, /remov(?:e|es) the false words/);
    assert.match(text, /keeps? no false claim with a note/);
  }
  assert.ok(skills[0].includes('Write no note under a false claim'));
  assert.ok(skills[0].includes('keeps its line and its group'));
});
