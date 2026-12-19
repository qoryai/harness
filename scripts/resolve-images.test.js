// Tests of modules/software-factory/plugins/docker-compose/resolve-images.cjs, the image
// resolver: the images and skipped names of Dockerfiles and compose files, the stops and
// their first line, and the path of the resolver in a composed harness home. The compose
// tests run the real compose plugin where it is installed; the errors of compose come from a
// stand-in for docker. scripts/check.sh runs them, with QORY set.
'use strict';

const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const PLUGIN = path.join(ROOT, 'modules/software-factory/plugins/docker-compose');
const RESOLVER = path.join(PLUGIN, 'resolve-images.cjs');
const NO_PLUGIN = 'Add the docker compose plugin to the run\'s image: the image resolver ' +
  'reads compose files with it.';
const NO_COMPOSE = spawnSync('docker', ['compose', 'version'],
  { env: { PATH: process.env.PATH, HOME: process.env.HOME } }).status !== 0;

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'resolve-images-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

let count = 0;

// resolve writes files, { <path>: <text> }, to a new checkout and runs the resolver there,
// after prepare(dir), where dir has checkout/ and bin/. bin, when given, is { error }: a
// stand-in for docker that has the compose plugin and fails each docker compose config with
// error, or error(dir), on stderr. It returns { status, stdout, stderr, images, skipped, env }:
// images and skipped are null when the file is missing, and env is the environment of the
// stand-in.
function resolve(files, { bin, env = {}, prepare = () => {} } = {}) {
  count += 1;
  const dir = path.join(tmp, `case-${count}`);
  const checkout = path.join(dir, 'checkout');
  const out = path.join(dir, 'out');
  const fake = path.join(dir, 'bin');
  for (const folder of [checkout, out, fake]) fs.mkdirSync(folder, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(checkout, name)), { recursive: true });
    fs.writeFileSync(path.join(checkout, name), text);
  }
  if (bin) {
    fs.writeFileSync(path.join(fake, 'error.txt'),
      typeof bin.error === 'function' ? bin.error(dir) : bin.error);
    fs.writeFileSync(path.join(fake, 'docker'), '#!/bin/sh\nhere=$(dirname "$0")\n' +
      'env > "$here/env.txt"\n[ "$2" = version ] && exit 0\ncat "$here/error.txt" >&2\nexit 1\n',
    { mode: 0o755 });
  }
  prepare(dir);
  const done = spawnSync(process.execPath, [RESOLVER], { cwd: checkout, encoding: 'utf8',
    env: { PATH: bin ? `${fake}:/usr/bin:/bin` : process.env.PATH, HOME: process.env.HOME,
      QORY_RESOLVE_OUTPUT: out, ...env } });
  const read = (name) => (fs.existsSync(path.join(out, name))
    ? JSON.parse(fs.readFileSync(path.join(out, name), 'utf8')) : null);
  const stub = path.join(fake, 'env.txt');
  return { status: done.status, stdout: done.stdout, stderr: done.stderr,
    images: read('images.json'), skipped: read('skipped.json'),
    env: fs.existsSync(stub) ? fs.readFileSync(stub, 'utf8') : null };
}

// stopped asserts that done stopped with line, its first and only output, and wrote no file.
function stopped(done, line) {
  assert.equal(done.status, 1);
  assert.equal(done.stderr, `${line}\n`);
  assert.equal(done.stdout, '');
  assert.equal(done.images, null);
  assert.equal(done.skipped, null);
}

test('app-images.json names the resolver and the files of a project it reads', () => {
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(PLUGIN, 'app-images.json'), 'utf8')), {
    command: 'node /opt/qory/harness/modules/docker-compose/resolve-images.cjs',
    files: ['compose.yaml', 'compose.yml', 'docker-compose.yaml', 'docker-compose.yml',
      'Dockerfile'],
  });
});

test('a top-level Dockerfile gives its images, and skips an ARG with no value', () => {
  const done = resolve({ Dockerfile: [
    '# syntax=docker/dockerfile:1',
    'ARG VERSION=22',
    'ARG BASE=node:${VERSION}',
    'ARG TOOLS',
    'FROM --platform=linux/amd64 ${BASE} AS build',
    'COPY --from=example-org/assets:2 /assets /assets',
    'FROM \\',
    '  postgres:16 AS db',
    'FROM scratch',
    'COPY --from=build /app /app',
    'COPY --from=0 /app /app',
    'FROM build',
    'FROM ${TOOLS}',
    ''].join('\n') });
  assert.equal(done.status, 0, done.stderr);
  assert.deepEqual(done.images, ['docker/dockerfile:1', 'example-org/assets:2', 'node:22',
    'postgres:16']);
  assert.deepEqual(done.skipped, [{ kind: 'arg', name: 'TOOLS', file: 'Dockerfile', line: 13 }]);
  assert.equal(done.stdout, [
    'docker/dockerfile:1 from Dockerfile line 1',
    'example-org/assets:2 from Dockerfile line 6',
    'node:22 from Dockerfile line 5',
    'postgres:16 from Dockerfile line 7',
    'skipped arg TOOLS in Dockerfile line 13',
    ''].join('\n'));
  assert.equal(done.stderr, '');
});

test('a checkout with no compose file and no Dockerfile writes two empty lists', () => {
  const done = resolve({ 'README.md': '# web\n' });
  assert.equal(done.status, 0);
  assert.deepEqual([done.images, done.skipped, done.stdout], [[], [], '']);
});

test('a Dockerfile that links outside the checkout stops, with the fix first', () => {
  stopped(resolve({}, { prepare: (dir) => {
    fs.writeFileSync(path.join(dir, 'Dockerfile'), 'FROM node:22\n');
    fs.symlinkSync(path.join(dir, 'Dockerfile'), path.join(dir, 'checkout/Dockerfile'));
  } }), 'Keep Dockerfile inside the checkout: the resolver reads only the checkout\'s files.');
});

test('with no compose plugin, or no docker, a compose file stops with the fix', () => {
  const missing = path.join(tmp, 'no-docker');
  fs.mkdirSync(missing);
  stopped(resolve({ 'compose.yaml': 'services: {}\n' }, { env: { PATH: missing } }),
    NO_PLUGIN);
  // A docker with no compose plugin exits 1 on docker compose version.
  stopped(resolve({ 'compose.yaml': 'services: {}\n' }, { bin: { error: '' },
    prepare: (dir) => fs.writeFileSync(path.join(dir, 'bin/docker'),
      '#!/bin/sh\necho "docker: unknown command: docker compose" >&2\nexit 1\n') }),
  NO_PLUGIN);
});

test('invalid YAML stops with its file and line, in each form of compose', () => {
  const cases = [
    ['go-yaml load error in parser (while parsing a block mapping) at L2.C3-L4.C4: did not ' +
      'find expected key', 'compose.yaml', 4],
    ['yaml: line 7: did not find expected key', 'compose.yaml', 7],
  ];
  for (const [error, file, line] of cases) {
    stopped(resolve({ 'compose.yaml': 'services: {}\n' }, { bin: { error } }),
      `Fix ${file} line ${line}: it is not valid YAML.`);
  }
  // An included file: compose names it by its absolute path.
  const files = { 'compose.yaml': 'include: [db/compose.yaml]\n', 'db/compose.yaml': '[\n' };
  stopped(resolve(files, { bin: { error: (dir) => 'failed to parse ' +
    `${path.join(dir, 'checkout/db/compose.yaml')}: go-yaml load error in parser (while ` +
    'parsing a flow node) at L3.C1: did not find expected node content\n' } }),
  'Fix db/compose.yaml line 3: it is not valid YAML.');
});

test('another error of compose stops with its file and its last line, with paths from the checkout', () => {
  stopped(resolve({ 'compose.yaml': 'services: {}\n' }, { bin: { error: (dir) =>
    'level=warning msg="a warning"\nvalidating ' +
    `${path.join(dir, 'checkout/compose.yaml')}: services.web additional properties 'imag' ` +
    'not allowed\n' } }),
  'Fix compose.yaml: services.web additional properties \'imag\' not allowed');
  // An error in an included file names that file, and one with no name the compose file.
  const files = { 'compose.yaml': 'include: [db/compose.yaml]\n', 'db/compose.yaml': '' };
  stopped(resolve(files, { bin: { error: (dir) =>
    `validating ${path.join(dir, 'checkout/db/compose.yaml')}: services must be a mapping\n` } }),
  'Fix db/compose.yaml: services must be a mapping');
  stopped(resolve(files, { bin: { error: 'service "web" has neither an image nor a build\n' } }),
    'Fix compose.yaml: service "web" has neither an image nor a build');
});

test('a compose error with no line on stderr stops with the compose file to fix', () => {
  stopped(resolve({ 'compose.yaml': 'services: {}\n' }, { bin: { error: '' } }),
    'Fix compose.yaml: Docker Compose cannot read it.');
});

test('a remote include is skipped, and compose gets no variable of the run and no remote', () => {
  const done = resolve({ 'compose.yaml': ['include:', '  - oci://registry.example.com/web/db:1',
    '  - path: git@example.com:example-org/web.git', 'services:', '  web:',
    '    image: example-org/web', ''].join('\n') },
  { bin: { error: 'OCI remote resource is disabled by "COMPOSE_EXPERIMENTAL_OCI_REMOTE"\n' },
    env: { DATABASE_PASSWORD: 'secret-value', DOCKER_CONFIG: '/tmp/docker' } });
  assert.equal(done.status, 0, done.stderr);
  assert.deepEqual(done.images, []);
  assert.deepEqual(done.skipped, [
    { kind: 'include', name: 'oci://registry.example.com/web/db:1', file: 'compose.yaml',
      line: 2 },
    { kind: 'include', name: 'git@example.com:example-org/web.git', file: 'compose.yaml',
      line: 3 }]);
  const names = done.env.split('\n').filter(Boolean).map((line) => line.split('=')[0]);
  assert.ok(!names.includes('DATABASE_PASSWORD') && !names.includes('DOCKER_CONFIG'), names);
  assert.match(done.env, /^COMPOSE_EXPERIMENTAL_GIT_REMOTE=false$/m);
  assert.match(done.env, /^COMPOSE_EXPERIMENTAL_OCI_REMOTE=false$/m);
});

test('compose: images, builds, .env and defaults; a name with no value is skipped', { skip: NO_COMPOSE }, () => {
  const done = resolve({
    '.env': 'TAG=2\n',
    'compose.yaml': [
      'services:',
      '  web:',
      '    build:',
      '      context: .',
      '      args:',
      '        BASE: node:22',
      '        TOOLS: ${TOOLS_IMAGE}',
      '    image: example-org/web',
      '  db:',
      '    image: postgres:16',
      '    environment:',
      '      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set the password}',
      '  cache:',
      '    image: example-org/cache:${TAG}',
      '  docs:',
      '    image: example-org/docs:${DOCS_TAG:-1}',
      '  api:',
      '    image: example-org/api:${API_TAG}',
      ''].join('\n'),
    Dockerfile: 'ARG BASE\nARG TOOLS\nFROM ${BASE} AS build\nCOPY --from=${TOOLS} /t /t\n' +
      'FROM build\n',
  });
  assert.equal(done.status, 0, done.stderr);
  // The image of a service with a build names the image that the build makes.
  assert.deepEqual(done.images, ['example-org/cache:2', 'example-org/docs:1', 'node:22',
    'postgres:16']);
  // In the order of the services, which compose sorts by name.
  assert.deepEqual(done.skipped, [
    { kind: 'variable', name: 'API_TAG', file: 'compose.yaml', line: 18 },
    { kind: 'arg', name: 'TOOLS', file: 'Dockerfile', line: 4 }]);
  assert.equal(done.stdout, [
    'example-org/cache:2 from compose.yaml line 14',
    'example-org/docs:1 from compose.yaml line 16',
    'node:22 from Dockerfile line 3',
    'postgres:16 from compose.yaml line 10',
    'skipped variable API_TAG in compose.yaml line 18',
    'skipped arg TOOLS in Dockerfile line 4',
    ''].join('\n'));
});

test('a file that compose reads outside the checkout stops before compose runs', () => {
  const outside = 'inside the checkout: the resolver reads only the checkout\'s files.';
  const compose = 'services:\n  web:\n    image: postgres:16\n';
  // A stand-in docker that fails every docker compose config: the stop comes before it.
  const bin = { error: 'unexpected config\n' };
  stopped(resolve({ 'compose.yaml': compose }, { bin, prepare: (dir) => {
    fs.writeFileSync(path.join(dir, 'env'), 'DATABASE_PASSWORD=secret-value\n');
    fs.symlinkSync(path.join(dir, 'env'), path.join(dir, 'checkout/.env'));
  } }), `Keep .env ${outside}`);
  const cases = [
    ['include:\n  - db/compose.yaml\n  - path: ../shared/compose.yaml\n', '../shared/compose.yaml'],
    ['include: [../shared/compose.yaml]\n', '../shared/compose.yaml'],
    ['include:\n  - path: db/compose.yaml\n    env_file: ../.env\n', '../.env'],
  ];
  for (const [include, file] of cases) {
    stopped(resolve({ 'compose.yaml': `${include}${compose}` }, { bin }),
      `Keep ${file} ${outside}`);
  }
  // An include of an include, an include of a file of COMPOSE_FILE, and a missing file of
  // COMPOSE_FILE.
  stopped(resolve({ 'compose.yaml': `include:\n  - db/compose.yaml\n${compose}`,
    'db/compose.yaml': 'include:\n  - ../../shared/compose.yaml\n' }, { bin }),
  `Keep ../shared/compose.yaml ${outside}`);
  stopped(resolve({ 'compose.yaml': compose, 'web.yaml': 'include: [../shared/compose.yaml]\n',
    '.env': 'COMPOSE_FILE=compose.yaml:web.yaml\n' }, { bin }),
  `Keep ../shared/compose.yaml ${outside}`);
  stopped(resolve({ 'compose.yaml': compose,
    '.env': 'COMPOSE_FILE=compose.yaml:../shared/compose.yaml\n' }, { bin }),
  `Keep ../shared/compose.yaml ${outside}`);
  // The file of an extends, as a block and as a flow mapping, also in an included file.
  // The override file beside the compose file: a link outside, or one with an extends outside.
  stopped(resolve({ 'compose.yaml': compose }, { bin, prepare: (dir) => {
    fs.writeFileSync(path.join(dir, 'override.yml'), compose);
    fs.symlinkSync(path.join(dir, 'override.yml'), path.join(dir, 'checkout/compose.override.yml'));
  } }), `Keep compose.override.yml ${outside}`);
  stopped(resolve({ 'docker-compose.yml': compose, 'compose.override.yaml':
    'services:\n  web:\n    extends: {file: ../shared/compose.yaml, service: web}\n' }, { bin }),
  `Keep ../shared/compose.yaml ${outside}`);
  // The included file is in db/, so its path goes up two folders.
  for (const extend of ['extends:\n      file: ../../shared/compose.yaml\n      service: web',
    'extends: {service: web, file: "../../shared/compose.yaml"}']) {
    stopped(resolve({ 'compose.yaml': `include: [db/compose.yaml]\n${compose}`,
      'db/compose.yaml': `services:\n  db:\n    ${extend}\n` }, { bin }),
    `Keep ../shared/compose.yaml ${outside}`);
  }
});

test('compose: a required name with no value is skipped, and one in the .env is read', { skip: NO_COMPOSE }, () => {
  const files = {
    'compose.yaml': [
      'services:',
      '  web:',
      '    image: example-org/web:${TAG:?set TAG}',
      '  db:',
      '    image: example-org/db:${DB_TAG:-1}',
      '    environment:',
      '      POSTGRES_PASSWORD: ${DB:?set DB}',
      '  app:',
      '    build:',
      '      context: .',
      '      args:',
      '        NPM_TOKEN: ${NPM_TOKEN:?}',
      ''].join('\n'),
    Dockerfile: 'ARG NPM_TOKEN\nFROM node:22\nFROM example-org/tools:${NPM_TOKEN}\n',
  };
  const done = resolve(files);
  assert.equal(done.status, 0, done.stderr);
  assert.deepEqual(done.images, ['example-org/db:1', 'node:22']);
  assert.deepEqual(done.skipped, [
    { kind: 'arg', name: 'NPM_TOKEN', file: 'Dockerfile', line: 3 },
    { kind: 'variable', name: 'TAG', file: 'compose.yaml', line: 3 }]);
  const set = resolve({ ...files, '.env': 'TAG=3\n' });
  assert.equal(set.status, 0, set.stderr);
  assert.deepEqual(set.images, ['example-org/db:1', 'example-org/web:3', 'node:22']);
  assert.ok(!set.stdout.includes('unused') && !done.stdout.includes('unused'));
});

test('compose: a build context outside the checkout stops, with the fix first', { skip: NO_COMPOSE }, () => {
  stopped(resolve({ 'compose.yaml': 'services:\n  web:\n    image: postgres:16\n  app:\n' +
    '    build: ../shared\n' }), 'Keep ../shared/Dockerfile inside the checkout: the resolver ' +
    'reads only the checkout\'s files.');
});

test('compose: every image goes to images.json, and at most 20 skipped names', { skip: NO_COMPOSE }, () => {
  const services = (count, image) => ['services:', ...Array.from({ length: count },
    (_, index) => `  s${index}:\n    image: ${image(index)}`), ''].join('\n');
  // qory applies the limit of 20 images of a pass.
  const many = resolve({ 'compose.yaml': services(21, (index) => `example-org/web:${index}`) });
  assert.equal(many.status, 0, many.stderr);
  assert.equal(many.images.length, 21);
  assert.deepEqual(many.skipped, []);
  const unset = resolve({ 'compose.yaml':
    services(22, (index) => `example-org/web:\${T${index}}`) });
  assert.equal(unset.status, 0, unset.stderr);
  assert.deepEqual(unset.images, []);
  assert.equal(unset.skipped.length, 20);
});

test('a compose of the module puts the resolver where app-images.json runs it', () => {
  const qory = process.env.QORY;
  assert.ok(qory, 'Set QORY to the qory binary, as scripts/check.sh does.');
  const source = path.join(tmp, 'source');
  const checkout = path.join(tmp, 'composed');
  fs.mkdirSync(checkout, { recursive: true });
  for (const name of ['qory.yaml', 'modules', 'stacks']) {
    fs.cpSync(path.join(ROOT, name), path.join(source, name), { recursive: true });
  }
  const quoted = `'${source.replace(/'/g, "''")}'`;
  fs.writeFileSync(path.join(checkout, 'qory.yaml'), ['harness:',
    `  extends: {path: ${quoted}, stack: software}`, '  modules:',
    `    - source: {path: ${quoted}, module: docker-compose}`, ''].join('\n'));
  const env = { ...process.env, HOME: tmp, XDG_CONFIG_HOME: tmp, GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null' };
  for (const dir of [source, checkout]) execFileSync('git', ['init', '-q'], { cwd: dir, env });
  execFileSync(qory, ['harness', 'compose', '--runtime', 'claude'], { cwd: checkout, env,
    stdio: 'pipe' });
  const home = path.join(checkout, '.qory/harness');
  const { command } = JSON.parse(fs.readFileSync(path.join(PLUGIN, 'app-images.json'), 'utf8'));
  const script = command.replace('node /opt/qory/harness/', '');
  assert.equal(fs.readFileSync(path.join(home, script), 'utf8'),
    fs.readFileSync(RESOLVER, 'utf8'));
  assert.ok(fs.existsSync(path.join(home, 'modules/docker-compose/app-images.json')));
});
