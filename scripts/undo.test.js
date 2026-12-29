// Tests of the verb undo of running-a-software-workflow (verbs/undo.cjs, lib/undo.cjs, deepen of
// lib/git.cjs). Each test makes local repositories. A shallow checkout fetches as in a run: over
// https, through the proxy of HTTPS_PROXY, with the certificate of GIT_SSL_CAINFO. Both are one
// local program, SERVER, so no test calls the internet.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const composed = require('./composed-home.js');
const { watch } = require('./first-line.js');

const MODULES = path.join(__dirname, '../modules');
const { main } = require(path.join(MODULES, 'core/skills/running-a-workflow/checks.cjs'));
const git = require(path.join(MODULES,
  'software-factory/skills/running-a-software-workflow/lib/git.cjs'));

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'undo-test-')));
const HOST = 'git.example.com';
const SERVED = path.join(tmp, 'served');
const LOG = path.join(tmp, 'requests.log');
const CA = path.join(tmp, 'ca.pem');
const NO_GIT = { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' };
fs.mkdirSync(SERVED);

// SERVER serves the repositories of SERVED over https with git http-backend, behind a proxy that
// sends each CONNECT to it, and writes each address to LOG. /moved redirects to /example, and
// /private needs a password.
const SERVER = `
const [key, cert, served, log, ready] = process.argv.slice(2);
const fs = require('fs'), net = require('net');
const note = (line) => fs.appendFileSync(log, line + '\\n');
const site = require('https').createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
  note(req.method + ' ' + req.url);
  if (req.url.startsWith('/moved/')) return res.writeHead(302, { location: req.url.replace('/moved/', '/example/') }).end();
  if (req.url.startsWith('/private/')) return res.writeHead(401, { 'www-authenticate': 'Basic realm="x"' }).end();
  const [file, query = ''] = req.url.split('?');
  const cgi = require('child_process').spawn('git', ['http-backend'], { env: { PATH: process.env.PATH,
    GIT_PROJECT_ROOT: served, GIT_HTTP_EXPORT_ALL: '1', PATH_INFO: file, QUERY_STRING: query, REQUEST_METHOD: req.method,
    CONTENT_TYPE: req.headers['content-type'] || '', HTTP_CONTENT_ENCODING: req.headers['content-encoding'] || '',
    GIT_PROTOCOL: req.headers['git-protocol'] || '' } });
  req.pipe(cgi.stdin);
  const parts = [];
  cgi.stdout.on('data', (part) => parts.push(part));
  cgi.on('close', () => {
    const all = Buffer.concat(parts), end = all.indexOf('\\r\\n\\r\\n');
    let status = 200;
    for (const line of all.subarray(0, end).toString().split('\\r\\n')) {
      const [name, value] = line.split(': ');
      if (name === 'Status') status = parseInt(value, 10); else res.setHeader(name, value);
    }
    res.writeHead(status).end(all.subarray(end + 4));
  });
}).listen(0, '127.0.0.1', () => {
  const proxy = require('http').createServer((req, res) => { note('PLAIN ' + req.url); res.writeHead(403).end(); });
  proxy.on('connect', (req, socket) => {
    note('CONNECT ' + req.url);
    const to = net.connect(site.address().port, '127.0.0.1', () => {
      socket.write('HTTP/1.1 200 OK\\r\\n\\r\\n');
      to.pipe(socket).pipe(to);
    });
    to.on('error', () => socket.destroy());
    socket.on('error', () => to.destroy());
  });
  proxy.listen(0, '127.0.0.1', () => { fs.writeFileSync(ready + '.new', String(proxy.address().port)); fs.renameSync(ready + '.new', ready); });
});
`;

let server;
let PROXY;
test.before(() => {
  const key = path.join(tmp, 'key.pem');
  childProcess.execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days',
    '2', '-subj', `/CN=${HOST}`, '-addext', `subjectAltName=DNS:${HOST}`, '-keyout', key, '-out',
    CA], { stdio: 'ignore' });
  const script = path.join(tmp, 'server.js');
  const ready = path.join(tmp, 'port');
  fs.writeFileSync(script, SERVER);
  server = childProcess.spawn(process.execPath, [script, key, CA, SERVED, LOG, ready],
    { stdio: 'inherit' });
  for (let at = 0; at < 200 && !fs.existsSync(ready); at += 1) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
  PROXY = `http://127.0.0.1:${fs.readFileSync(ready, 'utf8')}`;
});
test.after(() => {
  if (server) server.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const sh = (dir, ...args) => childProcess.execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c',
  'user.email=t@example.com', '-c', 'commit.gpgSign=false', '-c', 'maintenance.auto=false', ...args],
{ encoding: 'utf8', env: { PATH: process.env.PATH, HOME: tmp, ...NO_GIT },
  stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (dir, file, text) => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
};
const read = (dir, file) => fs.readFileSync(path.join(dir, file), 'utf8');
const requests = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '');

let made = 0;
const LINES = Array.from({ length: 30 }, (_, at) => `line ${at + 1}\n`);
// lines returns the text of LINES with the lines of changed, by their number, replaced.
const lines = (changed = {}) => LINES.map((one, at) => (changed[at + 1]
  ? `${changed[at + 1]}\n` : one)).join('');

// repository makes a repository whose first commit has src/a.txt and docs/b.txt.
function repository() {
  made += 1;
  const dir = path.join(tmp, `repo-${made}`);
  fs.mkdirSync(dir);
  sh(dir, 'init', '-q', '-b', 'main');
  write(dir, 'src/a.txt', lines());
  write(dir, 'docs/b.txt', 'b\n');
  commit(dir, 'Start');
  return dir;
}

// commit commits every change of dir with message, and returns the id.
function commit(dir, message) {
  sh(dir, 'add', '-A');
  sh(dir, 'commit', '-q', '--allow-empty', '-m', message);
  return sh(dir, 'rev-parse', 'HEAD');
}

// change writes files, a map of a path to its text or null for none, and commits them.
function change(dir, message, files) {
  for (const [file, text] of Object.entries(files)) {
    if (text === null) fs.rmSync(path.join(dir, file)); else write(dir, file, text);
  }
  return commit(dir, message);
}

// pad adds count empty commits to dir.
function pad(dir, count) {
  const input = Array.from({ length: count }, (_, at) => 'commit refs/heads/main\n' +
    `committer t <t@example.com> ${1700000000 + at} +0000\ndata 3\npad\n` +
    `${at ? '' : `from ${sh(dir, 'rev-parse', 'HEAD')}\n`}\n`).join('');
  childProcess.execFileSync('git', ['-C', dir, 'fast-import', '--quiet', '--force'], { input });
  sh(dir, 'reset', '-q', '--hard', 'main');
}

// serve puts dir at name on SERVER, and shallow clones it at depth 1 as qory does, into folder.
function serve(dir, name, folder) {
  sh(dir, 'clone', '-q', '--bare', dir, path.join(SERVED, `${name}.git`));
  fs.mkdirSync(path.dirname(folder), { recursive: true });
  sh(tmp, 'clone', '-q', '--depth', '1', `file://${path.join(SERVED, `${name}.git`)}`, folder);
  sh(folder, 'remote', 'set-url', 'origin', `https://${HOST}/${name}.git`);
  return folder;
}

const target = (name, system = HOST, collection = name) => ({ collection,
  address: { system, path: name } });

// home composes a harness home for a run in dir, with members beside qory in its inputs.json,
// and returns its folder.
function home(dir, members = {}, qory = {}) {
  made += 1;
  const folder = path.join(tmp, `home-${made}`);
  composed.runHome(folder, { start_commits: [{ path: dir, commit: sh(dir, 'rev-parse', 'HEAD') }],
    ...qory });
  const file = path.join(folder, 'inputs.json');
  fs.writeFileSync(file, JSON.stringify({ ...members, ...JSON.parse(fs.readFileSync(file)) }));
  return folder;
}

const OUTSIDE = path.join(tmp, 'outside', 'modules', 'core');
composed.compose(path.join(tmp, 'outside'));

// undo calls the verb in dir, in the run of the harness home at, else outside a run. INPUTS in
// argv stands for the inputs.json of the run.
function undo(dir, argv, { at, env = {}, clones } = {}) {
  let out = '';
  let err = '';
  const first = watch();
  const status = main(['undo', ...argv.map((one) => (one === 'INPUTS'
    ? path.join(at, 'inputs.json') : one))], {
    out: { write: (chunk) => { out += chunk; } }, err: { write: (chunk) => { err += chunk; } },
    plugin: at ? path.join(at, 'modules', 'core') : OUTSIDE,
    cwd: dir, clones, firstLine: first.firstLine, artifacts: ['.qory/artifacts'],
    env: { PATH: process.env.PATH, HOME: tmp, HTTPS_PROXY: PROXY, GIT_SSL_CAINFO: CA, ...env },
  });
  first.check(status, err);
  return { status, out, err, lines: out.split('\n').filter(Boolean) };
}

// same asserts that the files of dir are those of the tree of git revert of ids, newest first,
// that nothing is staged or committed, and that .git has no state of a revert.
function same(dir, ids, head) {
  assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  assert.equal(sh(dir, 'diff', '--cached', '--name-only'), '');
  for (const name of ['REVERT_HEAD', 'sequencer', 'MERGE_MSG', 'index.lock', 'shallow.lock']) {
    assert.equal(fs.existsSync(path.join(dir, '.git', name)), false, name);
  }
  sh(dir, 'add', '-A');
  const got = sh(dir, 'write-tree');
  sh(dir, 'reset', '-q', '--hard');
  for (const id of ids) {
    const merge = sh(dir, 'rev-list', '--parents', '-1', id).split(' ').length > 2;
    sh(dir, 'revert', '--no-edit', ...(merge ? ['-m', '1'] : []), id);
  }
  assert.equal(got, sh(dir, 'rev-parse', 'HEAD^{tree}'));
}

test('undo: a squash is checked, then written as git revert writes it, with modes, links and names', () => {
  const dir = repository();
  write(dir, 'bin/run', '#!/bin/sh\n');
  fs.chmodSync(path.join(dir, 'bin/run'), 0o755);
  fs.symlinkSync('b.txt', path.join(dir, 'docs/link'));
  write(dir, 'old/gone.txt', 'gone\n');
  commit(dir, 'Add files');
  fs.rmSync(path.join(dir, 'docs/link'));
  fs.chmodSync(path.join(dir, 'bin/run'), 0o644);
  const id = change(dir, 'Change the lines (#12)', { 'src/a.txt': lines({ 3: 'three' }),
    'new/é x.txt': 'new\n', 'old/gone.txt': null });
  const head = change(dir, 'Later', { 'src/a.txt': lines({ 3: 'three', 25: 'later' }) });
  const files = ['bin/run', 'docs/link', 'new/é x.txt', 'old/gone.txt', 'src/a.txt'];
  const before = sh(dir, 'count-objects', '-v');
  const checked = undo(dir, [id, '--check']);
  assert.equal(checked.status, 0, checked.out + checked.err);
  assert.deepEqual(checked.lines, [...files, 'Checked: the undo changes 5 files.']);
  assert.equal(sh(dir, 'status', '--porcelain'), '');
  assert.equal(sh(dir, 'count-objects', '-v'), before);
  const at = home(dir);
  const done = undo(dir, [id, '--inputs', 'INPUTS'], { at });
  assert.equal(done.status, 0, done.out + done.err);
  assert.deepEqual(done.lines, [...files, 'Undid the change in 5 files; commit them.']);
  assert.equal(read(dir, 'src/a.txt'), lines({ 25: 'later' }));
  assert.equal(fs.existsSync(path.join(dir, 'new')), false);
  // A second call finds the changes of the first one, and changes nothing.
  const again = undo(dir, [id, '--inputs', 'INPUTS'], { at });
  assert.equal(again.status, 3);
  assert.equal(again.lines[0], 'Commit or undo each change of these files, then run undo again.');
  same(dir, [id], head);
  // HEAD is now the undone tree.
  const none = undo(dir, [id, '--check']);
  assert.equal(none.status, 1);
  assert.deepEqual(none.lines, ['Nothing to undo: HEAD does not have these changes.']);
});

test('undo: a merge commit goes back to its first parent', () => {
  const dir = repository();
  sh(dir, 'checkout', '-q', '-b', 'side');
  change(dir, 'One', { 'src/a.txt': lines({ 2: 'two' }) });
  change(dir, 'Two', { 'src/c.txt': 'c\n' });
  sh(dir, 'checkout', '-q', 'main');
  change(dir, 'Main', { 'docs/b.txt': 'main\n' });
  sh(dir, 'merge', '-q', '--no-ff', '-m', 'Merge side', 'side');
  const id = sh(dir, 'rev-parse', 'HEAD');
  const head = change(dir, 'Later', { 'src/a.txt': lines({ 2: 'two', 20: 'later' }) });
  const done = undo(dir, [id, '--inputs', 'INPUTS'], { at: home(dir) });
  assert.deepEqual(done.lines.slice(0, 2), ['src/a.txt', 'src/c.txt'], done.out);
  same(dir, [id], head);
});

test('undo: two commits on the same line are undone newest first, in any order of the call', () => {
  const dir = repository();
  const one = change(dir, 'One', { 'src/a.txt': lines({ 5: 'one' }) });
  const two = change(dir, 'Two', { 'src/a.txt': lines({ 5: 'two' }) });
  const head = change(dir, 'Later', { 'docs/b.txt': 'later\n' });
  assert.equal(undo(dir, [one, '--check']).status, 1);
  assert.equal(undo(dir, [two, one, '--check']).status, 0);
  const done = undo(dir, [one, two, '--inputs', 'INPUTS'], { at: home(dir) });
  assert.equal(done.status, 0, done.out + done.err);
  assert.equal(read(dir, 'src/a.txt'), lines());
  same(dir, [two, one], head);
});

test('undo: a conflict exits 1 with the files, and changes nothing', () => {
  const dir = repository();
  const id = change(dir, 'One', { 'src/a.txt': lines({ 5: 'one' }), 'docs/b.txt': 'one\n' });
  change(dir, 'Later', { 'src/a.txt': lines({ 5: 'later' }) });
  for (const [argv, at] of [[[id, '--check']], [[id, '--inputs', 'INPUTS'], home(dir)]]) {
    const got = undo(dir, argv, { at });
    assert.equal(got.status, 1, got.err);
    assert.deepEqual(got.lines, ['Does not apply cleanly: newer changes touch the same lines.',
      'src/a.txt']);
    assert.equal(sh(dir, 'status', '--porcelain'), '');
  }
});

test('undo: a change in the working folder is not written over, whatever hides it from git', () => {
  const dir = repository();
  write(dir, '.gitignore', 'ignored/\n');
  commit(dir, 'Ignore');
  const id = change(dir, 'One', { 'src/a.txt': lines({ 5: 'one' }), 'docs/b.txt': null });
  const at = home(dir);
  const refused = (file) => {
    const got = undo(dir, [id, '--inputs', 'INPUTS'], { at });
    assert.equal(got.status, 3, got.out);
    assert.deepEqual(got.lines.slice(0, 2), ['Commit or undo each change of these files, then run ' +
      'undo again.', `  ${file}`]);
  };
  write(dir, 'src/a.txt', 'mine\n');
  refused('src/a.txt');
  sh(dir, 'update-index', '--assume-unchanged', 'src/a.txt');
  refused('src/a.txt');
  assert.equal(read(dir, 'src/a.txt'), 'mine\n');
  write(dir, 'src/a.txt', lines({ 5: 'one' }));
  write(dir, 'docs/b.txt', 'untracked\n');
  refused('docs/b.txt');
  assert.equal(read(dir, 'docs/b.txt'), 'untracked\n');
  // A staged change counts, also when the file itself is as in HEAD.
  fs.rmSync(path.join(dir, 'docs/b.txt'));
  sh(dir, 'update-index', '--no-assume-unchanged', 'src/a.txt');
  write(dir, 'src/a.txt', 'staged\n');
  sh(dir, 'add', 'src/a.txt');
  const staged = sh(dir, 'ls-files', '-s');
  write(dir, 'src/a.txt', lines({ 5: 'one' }));
  refused('src/a.txt');
  assert.equal(sh(dir, 'ls-files', '-s'), staged);
  sh(dir, 'reset', '-q');
  fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
  // A link in place of a folder leads no write out of the checkout.
  const outside = path.join(tmp, 'elsewhere');
  fs.mkdirSync(outside, { recursive: true });
  fs.rmSync(path.join(dir, 'docs'), { recursive: true });
  fs.symlinkSync(outside, path.join(dir, 'docs'));
  refused('docs/b.txt');
  assert.deepEqual(fs.readdirSync(outside), []);
  // A change of another file stays, and .qory too.
  fs.rmSync(path.join(dir, 'docs'));
  write(dir, 'other.txt', 'mine\n');
  write(dir, '.qory/keep', 'mine\n');
  assert.equal(undo(dir, [id, '--inputs', 'INPUTS'], { at }).status, 0);
  assert.equal(read(dir, 'other.txt') + read(dir, '.qory/keep'), 'mine\nmine\n');
});

test('undo: files that git would write in another way do not apply', () => {
  const cases = {
    'a file under .qory': ['.qory/x', '', 'x\n'],
    'a file of Git LFS': ['big.bin', '*.bin filter=lfs diff=lfs merge=lfs -text\n', 'x\n'],
    'a file with CRLF line ends': ['a.bat', '*.bat text eol=crlf\n', 'x\n'],
    'a file in another encoding': ['a.rc', '*.rc working-tree-encoding=UTF-16LE\n', null],
    'a file with ident': ['a.c', '*.c ident\n', '$Id$\n'],
  };
  for (const [name, [file, attributes, text]] of Object.entries(cases)) {
    const dir = repository();
    change(dir, 'Attributes', { '.gitattributes': attributes });
    const id = change(dir, name, { [file]: text === null ? Buffer.from('x\n', 'utf16le') : text });
    const got = undo(dir, [id, '--check']);
    assert.equal(got.status, 1, name);
    assert.deepEqual(got.lines, ['Does not apply cleanly: undo cannot write these files.', file]);
    // Another file of the same repository applies, and so does one with text=auto or eol=lf.
    change(dir, 'More', { '.gitattributes': `${attributes}* text=auto\n*.txt eol=lf\n` });
    const other = change(dir, 'Other', { 'src/a.txt': lines({ 5: 'one' }) });
    assert.equal(undo(dir, [other, '--check']).status, 0, name);
  }
});

test('undo: a file with the attribute binary applies whole, and not when its lines are merged', () => {
  const dir = repository();
  change(dir, 'Attributes', { '.gitattributes': '*.txt binary\n' });
  const id = change(dir, 'One', { 'src/a.txt': lines({ 5: 'one' }) });
  assert.equal(undo(dir, [id, '--check']).status, 0);
  change(dir, 'Later', { 'src/a.txt': lines({ 5: 'one', 20: 'later' }) });
  const got = undo(dir, [id, '--check']);
  assert.equal(got.status, 1);
  assert.deepEqual(got.lines.slice(1), ['src/a.txt']);
});

test('undo: a submodule, a file that becomes a folder and the first commit do not apply', () => {
  const dir = repository();
  sh(dir, 'update-index', '--add', '--cacheinfo', `160000,${sh(dir, 'rev-parse', 'HEAD')},sub`);
  sh(dir, 'commit', '-q', '-m', 'Submodule');
  const module = sh(dir, 'rev-parse', 'HEAD');
  assert.deepEqual(undo(dir, [module, '--check']).lines.slice(1), ['sub']);
  sh(dir, 'rm', '-q', '--cached', 'sub');
  fs.rmSync(path.join(dir, 'docs/b.txt'));
  fs.rmdirSync(path.join(dir, 'docs'));
  write(dir, 'docs', 'a file now\n');
  const id = commit(dir, 'Kind');
  const got = undo(dir, [id, '--check']);
  assert.equal(got.status, 1);
  assert.ok(got.lines.includes('docs') && got.lines.includes('docs/b.txt'), got.out);
  const first = sh(dir, 'rev-list', '--max-parents=0', 'HEAD');
  assert.equal(undo(dir, [first, '--check']).lines[0],
    'Does not apply cleanly: the commit is the first of the repository.');
});

// tree writes a tree of dir with files, a map of a path to [mode, text], on top of the tree of
// HEAD, and returns its id. It writes no file and no index, so the tree can have names that this
// disk or git add refuses, such as Lib beside lib/.
function tree(dir, files) {
  const make = (entries, base) => childProcess.execFileSync('git', ['-C', dir, 'mktree', '-z'],
    { input: [...base, ...entries.map(([mode, type, id, name]) => `${mode} ${type} ${id}\t${name}`)]
      .map((one) => `${one}\0`).join(''), encoding: 'utf8' }).trim();
  const folders = new Map([['', []]]);
  for (const [file, [mode, text]] of Object.entries(files)) {
    const id = childProcess.execFileSync('git', ['-C', dir, 'hash-object', '-w', '--stdin'],
      { input: text, encoding: 'utf8' }).trim();
    const [folder, name] = file.includes('/') ? file.split('/') : ['', file];
    folders.set(folder, [...(folders.get(folder) || []), [mode, 'blob', id, name]]);
  }
  const top = folders.get('');
  for (const [folder, entries] of folders) {
    if (folder) top.push(['040000', 'tree', make(entries, []), folder]);
  }
  return make(top, sh(dir, 'ls-tree', '-z', 'HEAD').split('\0').filter(Boolean));
}

test('undo: names that a disk without case or Unicode forms reads as one do not apply', () => {
  const outside = path.join(tmp, 'folded');
  fs.mkdirSync(outside, { recursive: true });
  const file = ['100644', 'x\n'];
  const link = ['120000', outside];
  const cases = {
    'a link and a folder in another case': { Lib: link, 'lib/pwn.sh': file },
    'a link and a folder in another Unicode form': { 'caf\u00e9': link, 'cafe\u0301/pwn.sh': file },
    'a link and a folder with the long s': { '\u017frc': link, 'Src/pwn.sh': file },
    'two files in another case': { 'one.txt': file, 'One.txt': file },
    'a folder .QORY': { '.QORY/x.json': file },
    'a folder .git in another case': { '.Git/config': file },
    'a folder .git with a hidden character': { '.g\u200cit/config': file },
  };
  for (const [name, files] of Object.entries(cases)) {
    const dir = repository();
    const start = sh(dir, 'rev-parse', 'HEAD');
    const without = sh(dir, 'rev-parse', 'HEAD^{tree}');
    const added = sh(dir, 'commit-tree', tree(dir, files), '-p', start, '-m', 'Add');
    const removed = sh(dir, 'commit-tree', without, '-p', added, '-m', 'Remove');
    sh(dir, 'update-ref', 'HEAD', removed);
    const refused = ['Does not apply cleanly: undo cannot write these files.',
      ...Object.keys(files).sort()];
    // The undo of the removal would write the files, and the undo of the commit before it would
    // remove them.
    for (const [head, id, argv] of [[removed, removed, ['--inputs', 'INPUTS']],
      [removed, removed, ['--check']], [added, added, ['--check']]]) {
      sh(dir, 'update-ref', 'HEAD', head);
      const got = undo(dir, [id, ...argv], { at: home(dir) });
      assert.equal(got.status, 1, `${name}: ${got.out}${got.err}`);
      assert.deepEqual(got.lines.map((one) => one.replace('\\u200c', '\u200c').replace(/^"|"$/g, '')),
        refused, name);
    }
    sh(dir, 'update-ref', 'HEAD', removed);
    assert.equal(sh(dir, 'status', '--porcelain'), '', name);
    assert.deepEqual(fs.readdirSync(outside), [], name);
  }
});

test('undo: a write stops at a folder that is a link by then', () => {
  const SKILL = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
  class Missing extends Error {}
  const { write: writeFiles } = require(path.join(SKILL, 'lib/undo.cjs'))({ Missing });
  const outside = path.join(tmp, 'linked');
  fs.mkdirSync(outside);
  const none = '000000';
  const run = (changes, blobs) => {
    made += 1;
    const top = path.join(tmp, `write-${made}`);
    fs.mkdirSync(top);
    const space = { top, head: 'HEAD', index: 'index', ok: ([name, , id]) => (name === 'cat-file'
      ? Buffer.from(blobs[id]) : '') };
    assert.throws(() => writeFiles(space, changes, (one) => one), Missing);
    return top;
  };
  run([{ file: 'lib', old: none, now: '120000', newId: 'link' },
    { file: 'lib/pwn.sh', old: none, now: '100644', newId: 'text' }], { link: outside, text: 'x' });
  assert.deepEqual(fs.readdirSync(outside), []);
});

test('undo: foldCase is that of the hooks of core', () => {
  const { foldCase } = require(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/lib/undo.cjs'));
  const hooks = require(path.join(MODULES, 'core/hooks/reports-guard.cjs'));
  assert.equal(String(foldCase), String(hooks.foldCase));
});

test('undo: --inputs works only in a checkout that the run starts from', () => {
  const dir = repository();
  const id = change(dir, 'One (#12)', { 'src/a.txt': lines({ 5: 'one' }) });
  const clones = path.join(tmp, 'clones');
  const clone = serve(dir, 'example/inside', path.join(clones, HOST, 'example/inside'));
  sh(clone, 'fetch', '-q', '--unshallow', `file://${path.join(SERVED, 'example/inside.git')}`);
  const work = repository();
  const listed = { start_commits: [{ path: work, commit: sh(work, 'rev-parse', 'HEAD') }] };
  const start = sh(clone, 'rev-parse', 'HEAD');
  const members = { destinations: [{ id: 'tg_1', target: target('example/inside') }] };
  for (const qory of [listed, { start_commits: [] }, { ...listed, start_commits: [
    ...listed.start_commits, { path: clone, commit: start, read_only: true }] },
  { ...listed, branch_base: based(clone, start) }]) {
    const at = home(work, members, qory);
    for (const argv of [[id, '--inputs', 'INPUTS'], [id, '--compare', '--inputs', 'INPUTS']]) {
      const got = undo(clone, argv, { at, clones });
      assert.equal(got.status, 3, got.out);
      assert.equal(sh(clone, 'status', '--porcelain'), '');
    }
    // Without --inputs, nothing is written, so a clone passes.
    assert.equal(undo(clone, [id, '--check'], { at, clones }).status, 0);
  }
});

// based returns the member branch_base of the commit id of dir.
const based = (dir, id) => ({ commit: id, tree: sh(dir, 'rev-parse', `${id}^{tree}`) });

test('undo --compare: the committed reverse is one, and each other file is a difference', () => {
  const dir = repository();
  const one = change(dir, 'One', { 'src/a.txt': lines({ 5: 'one' }), 'new.txt': 'new\n' });
  const two = change(dir, 'Two', { 'src/a.txt': lines({ 5: 'two' }) });
  const start = change(dir, 'Later', { 'src/a.txt': lines({ 5: 'two', 20: 'later' }) });
  const at = home(dir, {}, { branch_base: based(dir, start) });
  const compare = (run = at, folder = []) => undo(dir, [one, two, '--compare', '--inputs',
    'INPUTS', ...folder], { at: run });
  // Before the commit, HEAD has none of the reverse.
  const none = compare();
  assert.equal(none.status, 1, none.err);
  assert.deepEqual(none.lines, ['Differs from the reverse:', 'new.txt', 'src/a.txt']);
  assert.equal(undo(dir, [one, two, '--inputs', 'INPUTS'], { at }).status, 0);
  write(dir, '.qory/note', 'left out\n');
  const head = commit(dir, 'Undo');
  const equal = compare();
  assert.equal(equal.status, 0, equal.out + equal.err);
  assert.deepEqual(equal.lines, [`The change is the reverse of ${one.slice(0, 12)}, ` +
    `${two.slice(0, 12)}.`]);
  assert.equal(sh(dir, 'status', '--porcelain') + sh(dir, 'rev-parse', 'HEAD'), head);
  // With no branch_base, the start commit of the session counts.
  assert.deepEqual(compare(home(dir, {}, { start_commits: [{ path: dir, commit: start }] })).lines,
    [`The change since ${start.slice(0, 12)} is the reverse of ${one.slice(0, 12)}, ` +
      `${two.slice(0, 12)}.`]);
  // A session that starts on the undone commit has nothing to compare with, so it is no pass.
  assert.equal(compare(home(dir)).status, 1);
  assert.equal(compare(home(dir, {}, { start_commits: [] })).status, 3);
  // A document beside it, a file that is not undone and one that is undone in another way.
  change(dir, 'More', { 'docs/note.md': 'note\n', 'new.txt': 'new\n',
    'src/a.txt': lines({ 5: 'other', 20: 'later' }) });
  const more = compare();
  assert.equal(more.status, 1);
  assert.deepEqual(more.lines, ['Differs from the reverse:', 'docs/note.md', 'new.txt',
    'src/a.txt']);
  assert.equal(undo(dir, [one, '--compare', '--check']).status, 2);
  assert.equal(undo(dir, [one, '--compare']).status, 2);
});

test('undo --compare: a base that was merged into the branch later is no difference', () => {
  const dir = repository();
  const id = change(dir, 'One', { 'src/a.txt': lines({ 5: 'one' }) });
  const cut = change(dir, 'Later', { 'docs/b.txt': 'later\n' });
  sh(dir, 'checkout', '-q', '-b', 'work');
  assert.equal(undo(dir, [id, '--inputs', 'INPUTS'], { at: home(dir) }).status, 0);
  const draft = commit(dir, 'Undo');
  sh(dir, 'checkout', '-q', 'main');
  const tip = change(dir, 'Base', { 'src/a.txt': lines({ 5: 'one', 25: 'base' }), 'base.txt': 'x\n' });
  sh(dir, 'checkout', '-q', 'work');
  sh(dir, 'merge', '-q', '--no-ff', '-m', 'Merge main', 'main');
  const compare = (qory) => undo(dir, [id, '--compare', '--inputs', 'INPUTS'],
    { at: home(dir, {}, qory) });
  // qory gives the merged base as branch_base after a merge with no conflict.
  assert.equal(compare({ branch_base: based(dir, tip) }).status, 0);
  // After one with conflicts, branch_base stays, and merge_start has the merge.
  const merge = sh(dir, 'commit-tree', `${draft}^{tree}`, '-p', draft, '-p', tip, '-m', 'start');
  assert.equal(compare({ branch_base: based(dir, cut), merge_start: merge }).status, 0);
  // A merge that no member tells of shows what it brought.
  assert.deepEqual(compare({ branch_base: based(dir, cut) }).lines, ['Differs from the reverse:',
    'base.txt', 'src/a.txt']);
});

test('undo --compare: a start commit that has the undo already is no pass', () => {
  const dir = repository();
  const id = change(dir, 'One', { 'src/a.txt': lines({ 5: 'one' }) });
  assert.equal(undo(dir, [id, '--inputs', 'INPUTS'], { at: home(dir) }).status, 0);
  commit(dir, 'Undo');
  const got = undo(dir, [id, '--compare', '--inputs', 'INPUTS'], { at: home(dir) });
  assert.equal(got.status, 1);
  assert.deepEqual(got.lines,
    ['Nothing to undo: the start of the change does not have these changes.']);
});

test('undo --compare: a shallow checkout gets the history below the base', () => {
  const dir = repository();
  const id = change(dir, 'One', { 'src/a.txt': lines({ 5: 'one' }) });
  pad(dir, 120);
  const work = serve(dir, 'example/compare', path.join(tmp, 'work-compare'));
  const start = sh(work, 'rev-parse', 'HEAD');
  write(work, 'src/a.txt', lines());
  commit(work, 'Undo by hand');
  const at = home(work, { target: target('example/compare') }, { branch_base: based(work, start) });
  const got = undo(work, [id, '--compare', '--inputs', 'INPUTS'], { at });
  assert.equal(got.status, 0, got.out + got.err);
});

test('undo --find: prints id, date and title of each commit with the text or the short id', () => {
  const dir = repository();
  const one = change(dir, 'Add the export page (#12)', { 'one.txt': '1\n' });
  const two = change(dir, 'Fix a typo\n\nFollows #12.', { 'two.txt': '2\n' });
  const day = sh(dir, 'log', '-1', '--format=%cs');
  const got = undo(dir, ['--find', '#12']);
  assert.equal(got.status, 0, got.err);
  assert.deepEqual(got.lines, [`${two} ${day} Fix a typo`,
    `${one} ${day} Add the export page (#12)`, 'Found 2 commits in 3.']);
  assert.equal(undo(dir, ['--find', one.slice(0, 8)]).lines[0].slice(0, 40), one);
  const none = undo(dir, ['--find', '#13']);
  assert.equal(none.status, 1);
  assert.deepEqual(none.lines, ['Not found in 3 commits: a commit with this text.']);
});

test('undo: wrong arguments exit 2', () => {
  const dir = repository();
  const id = sh(dir, 'rev-parse', 'HEAD');
  for (const argv of [[], ['--find'], ['--find', ' '], ['--find', 'a\nb'], [id], ['HEAD', '--check'],
    [id.slice(0, 8), '--check'], [id, '--check', 'x'], [id, '--inputs'], ['--check'],
    [id, '--check', '--folder'], [id, '--inputs', 'x', '--folder', '/tmp/clone'],
    [id, '--check', '--inputs', 'x']]) {
    assert.equal(undo(dir, argv).status, 2, argv.join(' '));
  }
});

test('undo: a shallow checkout gets the commit and its parent through the proxy of the run', () => {
  const dir = repository();
  const id = change(dir, 'One (#12)', { 'src/a.txt': lines({ 5: 'one' }) });
  pad(dir, 130);
  const head = change(dir, 'Later', { 'src/a.txt': lines({ 5: 'one', 20: 'later' }) });
  const work = serve(dir, 'example/shop', path.join(tmp, 'work-shop'));
  sh(work, 'config', 'remote.origin.url', 'https://other.example.com/example/shop.git');
  const config = read(work, '.git/config');
  const refs = sh(work, 'for-each-ref');
  const at = home(work, { target: target('example/shop') });
  const got = undo(work, [id, '--check'], { at });
  assert.equal(got.status, 0, got.out + got.err);
  assert.deepEqual(got.lines, ['src/a.txt', 'Checked: the undo changes 1 file.']);
  assert.match(requests(), new RegExp(`CONNECT ${HOST}:443\n`));
  assert.doesNotMatch(requests(), /other\.example\.com|PLAIN/);
  assert.equal(sh(work, 'cat-file', '-t', `${id}^1`), 'commit');
  sh(work, 'fsck', '--connectivity-only');
  assert.equal(read(work, '.git/config'), config);
  assert.equal(sh(work, 'for-each-ref'), refs);
  assert.equal(fs.existsSync(path.join(work, '.git/FETCH_HEAD')), false);
  // The history is there now, so the next call needs no fetch.
  const seen = requests();
  assert.equal(undo(work, [id, '--inputs', 'INPUTS'], { at }).status, 0);
  assert.equal(requests(), seen);
  same(work, [id], head);
});

test('undo: a clone of a destination and a folder of a change request take the address of the inputs', () => {
  const dir = repository();
  const id = change(dir, 'One (#12)', { 'src/a.txt': lines({ 5: 'one' }) });
  change(dir, 'Later', { 'docs/b.txt': 'later\n' });
  const clones = path.join(tmp, 'clones');
  const clone = serve(dir, 'example/clone', path.join(clones, HOST, 'example/clone'));
  const empty = repository();
  const at = home(empty, { destinations: [{ id: 'tg_1', target: target('example/clone') }] });
  const found = undo(empty, ['--find', '#12', '--folder', clone], { at, clones });
  assert.equal(found.status, 0, found.out + found.err);
  assert.equal(found.lines[0].slice(0, 40), id);
  // The whole history is there, so git removed the file shallow.
  assert.equal(fs.existsSync(path.join(clone, '.git/shallow')), false);
  assert.equal(undo(empty, [id, '--check', '--folder', clone], { at, clones }).status, 0);
  // Another folder is no clone of the run.
  assert.equal(undo(empty, [id, '--check', '--folder', dir], { at, clones }).status, 3);
  const name = 'example-shop-7';
  const folder = `.qory/change-requests/${name}`;
  const request = serve(dir, 'example/request', path.join(empty, folder));
  const run = home(empty, { destinations: [{ id: 'tg_1', target: target('example/request') }] },
    { start_commits: [{ path: request, commit: sh(request, 'rev-parse', 'HEAD') }],
      change_requests: [{ name, folder, collection: 'example/request', why: 'named' }] });
  const done = undo(empty, [id, '--inputs', 'INPUTS', '--folder', name], { at: run });
  assert.equal(done.status, 0, done.out + done.err);
  assert.equal(read(request, 'src/a.txt'), lines());
});

test('undo: the search ends after 2000 commits', () => {
  const dir = repository();
  const id = change(dir, 'One (#12)', { 'src/a.txt': lines({ 5: 'one' }) });
  pad(dir, 2100);
  const work = serve(dir, 'example/long', path.join(tmp, 'work-long'));
  const got = undo(work, [id, '--check'], { at: home(work, { target: target('example/long') }) });
  assert.equal(got.status, 1, got.err);
  assert.deepEqual(got.lines, [`Not found in 2000 commits: ${id}.`]);
  assert.equal(sh(work, 'rev-list', '--count', 'HEAD'), '2001');
});

test('undo: only plain https to a host of the run is opened', () => {
  const dir = repository();
  const id = change(dir, 'One (#12)', { 'src/a.txt': lines({ 5: 'one' }) });
  change(dir, 'Later', { 'docs/b.txt': 'later\n' });
  const work = serve(dir, 'example/plain', path.join(tmp, 'work-plain'));
  const served = `file://${path.join(SERVED, 'example/plain.git')}`;
  const run = (members, origin) => {
    sh(work, 'config', 'remote.origin.url', origin);
    return undo(work, [id, '--check'], { at: home(work, members) });
  };
  const other = { destinations: [{ id: 'tg_1', target: target('example/other') }] };
  const before = requests();
  for (const origin of [served, path.join(SERVED, 'example/plain.git'), `http://${HOST}/example/plain.git`,
    `https://user:pass@${HOST}/example/plain.git`, `https://${HOST}:8443/example/plain.git`,
    'https://other.example.com/example/plain.git', `ssh://git@${HOST}/example/plain.git`,
    `git@${HOST}:example/plain.git`, `ext::sh -c touch% ${tmp}/ran`, `https://${HOST}/../plain.git`,
    '--upload-pack=touch ran']) {
    const got = run(other, origin);
    assert.equal(got.status, 3, origin);
    assert.equal(got.lines[0], 'Take the Standard track: the older commits cannot be fetched.');
  }
  // Without a host in the inputs, and with an address there that is no plain one, none counts.
  const plain = `https://${HOST}/example/plain.git`;
  assert.equal(run({}, plain).status, 3);
  assert.equal(run({ target: target('example/plain', `${HOST}:8443`) }, plain).status, 3);
  assert.equal(run({ target: target('../plain') }, plain).status, 3);
  assert.equal(requests(), before);
  // A redirect, a host that needs a password and a certificate that is not trusted fail.
  for (const name of ['moved/plain', 'private/plain']) {
    const got = run({ target: target(name) }, plain);
    assert.equal(got.status, 3, name);
    assert.equal(got.lines[0], 'Take the Standard track: the older commits could not be fetched.');
  }
  const at = home(work, { target: target('example/plain') });
  assert.equal(undo(work, [id, '--check'], { at, env: { GIT_SSL_CAINFO: '',
    GIT_SSL_NO_VERIFY: '1' } }).status, 3);
  // The same origin counts with a host of the run.
  assert.equal(run(other, plain).status, 0);
});

test('deepen: opens no address that is not plain https', () => {
  for (const address of [`file://${SERVED}/x.git`, `http://${HOST}/x.git`, 'ext::sh -c x.git',
    `https://${HOST}/.git/x.git`, `https://${HOST}/a/../x.git`]) {
    assert.throws(() => git.deepen(Error, { address, ids: [], env: {} }), /only the https address/);
  }
});

// PROGRAMS has, for each way in which a checkout names a program, the config with RUN for the
// program, the attributes, whether .git/info/attributes has them in place of .gitattributes, and
// control, a plain git call in the checkout that starts the program: it shows that the config is
// one that git reads. CONTROL stands for the arguments of the merge that the undo makes.
const PROGRAMS = {
  'an ssh command': { config: { 'core.sshCommand': 'RUN', 'url.ssh://x.example.com/.insteadOf':
    `https://${HOST}/` }, control: ['fetch', 'origin'] },
  'an upload-pack': { config: { 'remote.origin.uploadpack': 'RUN', 'remote.origin.url': SERVED },
    control: ['fetch', 'origin'] },
  'an ext transport': { config: { 'protocol.ext.allow': 'always', 'url.ext::RUN .insteadOf':
    `https://${HOST}/` }, control: ['fetch', 'origin'] },
  'a git proxy': { config: { 'core.gitProxy': 'RUN', 'url.git://x.example.com/.insteadOf':
    `https://${HOST}/` }, control: ['fetch', 'origin'] },
  'a file system monitor': { config: { 'core.fsmonitor': 'RUN' }, control: ['status'] },
  'hooks in another folder': { config: { 'core.hooksPath': 'HOOKS' },
    control: ['commit', '--allow-empty', '-qm', 'x'] },
  'hooks in .git': { hooks: true, control: ['commit', '--allow-empty', '-qm', 'x'] },
  'a merge driver': { config: { 'merge.x.driver': 'RUN' }, attributes: '*.txt merge=x\n',
    refused: true, control: ['merge-tree', 'CONTROL'] },
  'a merge driver of .git alone': { config: { 'merge.x.driver': 'RUN' },
    attributes: '*.txt merge=x\n', info: true, control: ['merge-tree', 'CONTROL'] },
  'a default merge driver': { config: { 'merge.x.driver': 'RUN', 'merge.default': 'x' },
    control: ['merge-tree', 'CONTROL'] },
  'a smudge and a clean filter': { config: { 'filter.x.smudge': 'RUN', 'filter.x.clean': 'RUN',
    'filter.x.process': 'RUN' }, attributes: '*.txt filter=x\n', refused: true,
  control: ['checkout-index', '-f', 'src/a.txt'] },
  'a filter of .git alone': { config: { 'filter.x.smudge': 'RUN', 'filter.x.clean': 'RUN' },
    attributes: '*.txt filter=x\n', info: true, control: ['checkout-index', '-f', 'src/a.txt'] },
  'a diff driver': { config: { 'diff.x.command': 'RUN', 'diff.x.textconv': 'RUN',
    'diff.external': 'RUN' }, attributes: '*.txt diff=x\n', control: ['diff', 'HEAD^'] },
  'an alternate refs command': { config: { 'core.alternateRefsCommand': 'RUN' } },
  'a gpg program and a pager': { config: { 'gpg.program': 'RUN', 'core.pager': 'RUN',
    'log.showSignature': 'true', 'core.editor': 'RUN' } },
};

for (const [name, given] of Object.entries(PROGRAMS)) {
  test(`undo: ${name} that the checkout names does not start, in Explore and in Build`, () => {
    const dir = repository();
    if (given.attributes && !given.info) change(dir, 'Attributes', { '.gitattributes': given.attributes });
    const id = change(dir, 'One (#12)', { 'src/a.txt': lines({ 5: 'one' }) });
    // A later change of the same file, so that the undo merges its lines.
    const later = change(dir, 'Later', { 'src/a.txt': lines({ 5: 'one', 20: 'later' }) });
    made += 1;
    const short = `example/program-${made}`;
    const clones = path.join(tmp, 'clones');
    const work = serve(dir, short, path.join(clones, HOST, short));
    const marker = path.join(tmp, `ran-${made}`);
    const program = path.join(tmp, `program-${made}`);
    fs.writeFileSync(program, `#!/bin/sh\necho "$0 $*" >> '${marker}'\nexit 1\n`, { mode: 0o755 });
    const hooks = given.hooks ? path.join(work, '.git/hooks') : path.join(tmp, `hooks-${made}`);
    fs.mkdirSync(hooks, { recursive: true });
    for (const hook of ['pre-commit', 'post-checkout', 'reference-transaction', 'post-index-change',
      'pre-auto-gc']) fs.copyFileSync(program, path.join(hooks, hook));
    for (const [key, value] of Object.entries(given.config || {})) {
      sh(work, 'config', key.replace('RUN', program), value.replace('RUN', program)
        .replace('HOOKS', hooks));
    }
    if (given.info) write(work, '.git/info/attributes', given.attributes);
    const at = home(work, { target: target(short),
      destinations: [{ id: 'tg_1', target: target(short) }] });
    const calls = [undo(tmp, ['--find', '#12', '--folder', work], { at, clones }),
      undo(tmp, [id, '--check', '--folder', work], { at, clones }),
      undo(work, [id, '--inputs', 'INPUTS'], { at })];
    assert.equal(fs.existsSync(marker), false, fs.existsSync(marker) && read(tmp, path.basename(marker)));
    assert.deepEqual(calls.map((one) => one.status), given.refused ? [0, 1, 1] : [0, 0, 0],
      calls.map((one) => one.out + one.err).join('\n'));
    if (!given.refused) assert.equal(read(work, 'src/a.txt'), lines({ 20: 'later' }));
    if (!given.control) return;
    const control = given.control[1] !== 'CONTROL' ? given.control
      : ['merge-tree', '--write-tree', `--merge-base=${id}`, later, `${id}^`];
    fs.rmSync(path.join(work, 'src/a.txt'), { force: true });
    childProcess.spawnSync('git', ['-C', work, '-c', 'user.name=t', '-c', 'user.email=t@example.com',
      '--no-pager', ...control], { env: { PATH: process.env.PATH, HOME: tmp, ...NO_GIT } });
    assert.equal(fs.existsSync(marker), true, 'the control starts the program');
  });
}

test('undo: a credential helper and an askpass program do not start when the host asks for a password', () => {
  const dir = repository();
  const id = change(dir, 'One', { 'src/a.txt': lines({ 5: 'one' }) });
  change(dir, 'Later', { 'docs/b.txt': 'later\n' });
  const work = serve(dir, 'private/shop', path.join(tmp, 'work-private'));
  const marker = path.join(tmp, 'ran-credential');
  const program = path.join(tmp, 'program-credential');
  fs.writeFileSync(program, `#!/bin/sh\necho "$*" >> '${marker}'\nexit 1\n`, { mode: 0o755 });
  for (const key of ['credential.helper', `credential.https://${HOST}.helper`, 'core.askPass']) {
    sh(work, 'config', key, program);
  }
  const at = home(work, { target: target('private/shop') });
  const got = undo(work, [id, '--check'], { at, env: { GIT_ASKPASS: program, SSH_ASKPASS: program } });
  assert.equal(got.status, 3, got.out);
  assert.equal(got.lines[0], 'Take the Standard track: the older commits could not be fetched.');
  assert.equal(fs.existsSync(marker), false);
  childProcess.spawnSync('git', ['-C', work, 'fetch', 'origin'], { env: { PATH: process.env.PATH,
    HOME: tmp, ...NO_GIT, HTTPS_PROXY: PROXY, GIT_SSL_CAINFO: CA, GIT_TERMINAL_PROMPT: '0' } });
  assert.equal(fs.existsSync(marker), true, 'the control starts the program');
});
