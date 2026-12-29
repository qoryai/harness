// Tests of the plugins of the software factory, the modules typescript, react, nextjs, pnpm,
// vitest, playwright, drizzle, postgresql, redis and images: their manifests and exports, their
// check-commands.json, change-commands.json and surface-rules.json against the schemas, the
// example report of nextjs-reviewer against qory's review report schema, and a compose of the
// software stack, which has images, with the other nine: the members of agents/reviewers, the
// rows of role-notes.json, the role notes that sample files get, the lines of the verbs
// commands, surfaces and command, with a stand-in for pnpm and with ffmpeg for images, the
// arguments that the pattern of add takes, the commands that the guard denies, and the test
// files of usual layouts that the targeted rows of vitest and playwright take.
// scripts/check.sh runs them, with QORY and QORY_SOURCE set.
'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

delete process.env.QORY_RUN_ID;

const ROOT = path.join(__dirname, '..');
const MODULES = path.join(ROOT, 'modules');
// The folder of the plugins, the modules below the factory whose tools they are.
const PLUGINS = path.join(MODULES, 'software-factory/plugins');
const WORKFLOW = path.join(MODULES, 'core/skills/running-a-workflow');
const { main } = require(path.join(WORKFLOW, 'checks.cjs'));
const schema = require(path.join(WORKFLOW, 'lib/schema.cjs'));
const SOFTWARE = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
const SOFTWARE_SCHEMAS = path.join(SOFTWARE, 'schemas');
const { watch } = require('./first-line.js');
const { moduleDirs } = require('./module-dirs.cjs');

// The eleven plugins of the compose of the tests: the nine of APPENDED, in the order that the
// checkout's qory.yaml lists them, then the two that the software stack has.
const NAMES = ['drizzle', 'postgresql', 'redis', 'playwright', 'vitest', 'pnpm', 'nextjs',
  'react', 'typescript', 'images', 'package-managers'];
const APPENDED = NAMES.slice(0, -2);

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'plugins-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

test(
  'each plugin of the software factory has a manifest with its name and egress, and is exported',
  () => {
  // The path of each entry {name: <name>, path: <path>} of exports.modules in qory.yaml.
  const exported = new Map([...fs.readFileSync(path.join(ROOT, 'qory.yaml'), 'utf8')
    .matchAll(/^ {4}- \{name: ([a-z0-9-]+), path: ([^}]+)\}$/gm)].map((match) => match.slice(1)));
  for (const name of NAMES) {
    const manifest = fs.readFileSync(path.join(PLUGINS, name, 'qory-module.yaml'), 'utf8');
    assert.match(manifest, new RegExp(`^name: ${name}$`, 'm'), name);
    // pnpm declares the npm registry, for its change command add and its install
    // command, and playwright the hosts of its fetch of Chromium. A declared host opens
    // nothing: the policy of the run sets the hosts.
    const egress = { pnpm: 'registry\\.npmjs\\.org',
      playwright: 'cdn\\.playwright\\.dev, storage\\.googleapis\\.com, ' +
        'playwright\\.download\\.prss\\.microsoft\\.com' }[name] || '';
    assert.match(manifest, new RegExp(`^egress: \\[${egress}\\]$`, 'm'), name);
    // Only playwright fetches binaries, with the Playwright that the project installed.
    assert.equal(/^fetch:/m.test(manifest), name === 'playwright', name);
    assert.equal(exported.get(name), `software-factory/plugins/${name}`,
      `qory.yaml exports no module ${name} at its folder`);
    // Only pnpm sets variables: the store folder, by the name of pnpm 10 and of pnpm 11.
    assert.equal(/^env:/m.test(manifest), name === 'pnpm', name);
  }
  assert.match(fs.readFileSync(path.join(PLUGINS, 'pnpm/qory-module.yaml'), 'utf8'),
    /^env:\n {2}npm_config_store_dir: \/tmp\/pnpm-store\n {2}pnpm_config_store_dir: \/tmp\/pnpm-store\n$/m);
  assert.match(fs.readFileSync(path.join(PLUGINS, 'playwright/qory-module.yaml'), 'utf8'),
    /^fetch:\n {2}- node_modules\/\.bin\/playwright install chromium\n$/m);
  // Only nextjs provides an agent: one member of the group reviewers.
  for (const name of NAMES) {
    const manifest = fs.readFileSync(path.join(PLUGINS, name, 'qory-module.yaml'), 'utf8');
    assert.equal(/^provides:/m.test(manifest), name === 'nextjs', name);
  }
  assert.match(fs.readFileSync(path.join(PLUGINS, 'nextjs/qory-module.yaml'), 'utf8'),
    /^provides:\n {2}agents:\n {4}reviewers: \[nextjs-reviewer\]$/m);
});

test('each check-commands.json, change-commands.json and surface-rules.json passes its schema',
  () => {
  const commands = schema.load(SOFTWARE_SCHEMAS, 'check-commands');
  const changes = schema.load(SOFTWARE_SCHEMAS, 'change-commands');
  const rules = schema.load(path.join(WORKFLOW, 'schemas'), 'surface-rules');
  const found = { commands: [], changes: [], rules: [] };
  for (const { name, folder } of moduleDirs(MODULES)) {
    for (const [kind, file, loaded] of [['commands', 'check-commands.json', commands],
      ['changes', 'change-commands.json', changes], ['rules', 'surface-rules.json', rules]]) {
      const full = path.join(folder, file);
      if (!fs.existsSync(full)) continue;
      found[kind].push(name);
      assert.deepEqual(schema.errors(loaded, readJson(full), `${name}/${file}`), [], full);
    }
  }
  assert.deepEqual(found.commands.sort(), ['nextjs', 'playwright', 'vitest']);
  assert.deepEqual(found.changes.sort(), ['drizzle', 'images', 'package-managers', 'pnpm']);
  assert.deepEqual(found.rules, ['browser-screens', 'nextjs']);
  assert.deepEqual(readJson(path.join(PLUGINS, 'nextjs/surface-rules.json')).screens,
    ['browser-screens']);
});

test('the demo surface of browser-screens resolves in a composed home', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-surface-'));
  try {
    const plugin = require('./composed-home.js').compose(home);
    const { readDemoSurface } = require(path.join(WORKFLOW, 'lib/surfaces.cjs'));
    const demo = readDemoSurface(plugin, 'demo surface');
    assert.equal(demo.module, 'browser-screens');
    assert.deepEqual(demo.address, { kind: 'url' });
    assert.equal(fs.realpathSync(demo.replay),
      fs.realpathSync(path.join(MODULES, 'software-factory/replay/browser.cjs')));
    assert.equal(fs.realpathSync(demo.scriptSchema),
      fs.realpathSync(path.join(MODULES, 'browser-screens/schemas/browser-actions.schema.json')));
    // The demo author loads the skill that step-roles.json starts for the script step.
    assert.equal(demo.skill,
      readJson(path.join(MODULES, 'browser-screens/step-roles.json')).script.skill);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

// The prefix of a pnpm row: the option before exec keeps pnpm exec from installing first.
const PNPM = 'pnpm --config.verify-deps-before-run=false exec';
// The command of a playwright row for the package manager whose commands start with run.
// Playwright 1.44.0 and later read the first variable, and earlier versions the second.
const PLAYWRIGHT_JUNIT = 'node_modules/.cache/qory/playwright-junit.xml';
const playwrightLine = (run) => `PLAYWRIGHT_JUNIT_OUTPUT_FILE=${PLAYWRIGHT_JUNIT} ` +
  `PLAYWRIGHT_JUNIT_OUTPUT_NAME=${PLAYWRIGHT_JUNIT} ${run} playwright test ` +
  '--reporter=list,junit --output=node_modules/.cache/qory/playwright {path}';
const SPEC_GLOBS = ['**/*.spec.ts', '**/*.spec.js', '**/*.spec.mjs'];
// The package managers of the rows: the lockfile that a row's when has, and the prefix of its
// command, in the order of the rows of each kind.
const MANAGERS = [['pnpm-lock.yaml', PNPM], ['package-lock.json', 'npx'], ['yarn.lock', 'yarn']];

test('each module has one row set per package manager, pnpm first', () => {
  const rows = (name) => readJson(path.join(PLUGINS, name, 'check-commands.json'))
    .map((row) => `${row.kind} ${row.when.join(',')} ${row.command}`);
  assert.deepEqual(rows('nextjs'), MANAGERS.map(([lock, run]) =>
    `serve ${lock} ${run} next dev`));
  const vitest = (run) => `${run} vitest run --reporter=default --reporter=junit ` +
    '--outputFile.junit=node_modules/.cache/qory/junit.xml';
  assert.deepEqual(rows('vitest'), MANAGERS.map(([lock, run]) =>
    `targeted ${lock} ${vitest(run)}`));
  // The targeted rows run the unit tests only, so a Playwright spec matches no row.
  for (const row of readJson(path.join(PLUGINS, 'vitest/check-commands.json'))) {
    assert.deepEqual(row.tests, ['**/*.test.ts', '**/*.test.tsx']);
  }
  // Playwright offers targeted only: the variable sets the JUnit file, so that the project
  // needs no reporter in its config, and --output keeps test-results/ out of the checkout.
  assert.deepEqual(rows('playwright'), MANAGERS.map(([lock, run]) =>
    `targeted ${lock} ${playwrightLine(run)}`));
  for (const row of readJson(path.join(PLUGINS, 'playwright/check-commands.json'))) {
    assert.deepEqual([row.tests, row.result], [SPEC_GLOBS,
      { file: PLAYWRIGHT_JUNIT, format: 'junit' }]);
  }
});

test('the settings of nextjs allow its skill and its agent, and nothing else', () => {
  const settings = readJson(path.join(PLUGINS, 'nextjs/settings/claude/settings.json'));
  assert.deepEqual(settings, { permissions: { allow: ['Skill(harness:checking-nextjs)',
    'Agent(harness:nextjs-reviewer)'] } });
});

// The schema of a review report is qory's, read from QORY_SOURCE as scripts/checks.test.js
// reads it.
test('the example report of nextjs-reviewer passes the review report schema', () => {
  const file = path.join(process.env.QORY_SOURCE || '',
    'contracts/harness/v1/review-report.schema.json');
  assert.ok(process.env.QORY_SOURCE && fs.existsSync(file),
    'Set QORY_SOURCE to a folder with qory\'s contracts, as scripts/check.sh does.');
  const loaded = { file, schema: readJson(file) };
  loaded.patterns = schema.compile(loaded.schema, file);
  const text = fs.readFileSync(path.join(PLUGINS, 'nextjs/agents/nextjs-reviewer.md'), 'utf8');
  const block = /^## Expected output\n[\s\S]*?^```json\n([\s\S]*?)\n```$/m.exec(text);
  assert.ok(block, 'nextjs-reviewer: no json block in ## Expected output');
  const example = JSON.parse(block[1]);
  assert.deepEqual(schema.errors(loaded, example, 'report.json'), []);
  assert.equal(example.reviewer, 'nextjs-reviewer');
});

// composed composes a copy of this repository with qory, the binary that QORY names, from a
// checkout that extends the software stack and lists the nine modules of APPENDED, and returns
// the checkout. The rows of images come from the stack alone.
let composedCheckout = null;
function composed() {
  if (composedCheckout) return composedCheckout;
  const qory = process.env.QORY;
  assert.ok(qory, 'Set QORY to the qory binary, as scripts/check.sh does.');
  const source = path.join(tmp, 'source');
  const checkout = path.join(tmp, 'checkout');
  fs.mkdirSync(checkout, { recursive: true });
  for (const name of ['qory.yaml', 'modules', 'stacks']) {
    fs.cpSync(path.join(ROOT, name), path.join(source, name), { recursive: true });
  }
  const quoted = `'${source.replace(/'/g, "''")}'`;
  fs.writeFileSync(path.join(checkout, 'qory.yaml'), [
    'harness:',
    `  extends: {path: ${quoted}, stack: software}`,
    '  modules:',
    ...APPENDED.map((name) => `    - source: {path: ${quoted}, module: ${name}}`),
    ''].join('\n'));
  const env = { ...process.env, HOME: tmp, XDG_CONFIG_HOME: tmp, GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null' };
  for (const dir of [source, checkout]) execFileSync('git', ['init', '-q'], { cwd: dir, env });
  execFileSync(qory, ['harness', 'compose', '--runtime', 'claude'], { cwd: checkout, env,
    stdio: 'pipe' });
  composedCheckout = checkout;
  return checkout;
}

const home = () => path.join(composed(), '.qory/harness');

test('a compose with the eleven modules has 9 reviewers and 12 role notes', () => {
  assert.ok(fs.existsSync(path.join(home(), 'modules/images/change-commands.json')),
    'the software stack composes images');
  assert.ok(fs.existsSync(path.join(home(), 'modules/package-managers/change-commands.json')),
    'the software stack composes package-managers');
  const rows = readJson(path.join(home(), 'roles.json')).roles;
  const reviewers = rows.filter((row) => row.role === 'agents/reviewers');
  assert.deepEqual(reviewers.map((row) => row.agent), ['code-reviewer', 'test-reviewer',
    'acceptance-reviewer', 'security-reviewer', 'data-reviewer', 'failure-reviewer',
    'interface-reviewer', 'accessibility-reviewer', 'nextjs-reviewer']);
  assert.deepEqual(reviewers.at(-1).paths, ['**/app/**', '**/actions/**', '**/proxy.ts',
    '**/middleware.ts', '**/next.config.*', '**/env.ts']);
  const notes = readJson(path.join(home(), 'role-notes.json')).notes;
  const roles = (...names) => names.map((name) => `agents/${name}`);
  const all = roles('developer', 'debugger', 'check-writer', 'check-review', 'reviewers');
  // The writers and the reviewer of a proposal and the writer of a spec get the notes on the
  // packages that move together.
  const drafts = roles('proposal-author', 'proposal-review', 'spec-author');
  const data = roles('developer', 'debugger', 'planner', 'reviewers');
  assert.deepEqual(Object.fromEntries(notes.map((note) => [note.name,
    `${note.module} ${note.layer} ${note.roles.join(',')}`])), {
    'drizzle-migrations': `drizzle 0 ${data}`,
    'nextjs-build-plan': `nextjs 0 ${[...roles('planner'), ...drafts]}`,
    'nextjs-code': `nextjs 0 ${all}`,
    'nextjs-exploring': `nextjs 0 ${roles('explorer')}`,
    'playwright-tests': `playwright 0 ${all}`,
    'pnpm-packages': `pnpm 0 ${[...data, ...drafts]}`,
    'postgresql-changes': `postgresql 0 ${data}`,
    'react-components': `react 0 ${all}`,
    'react-packages': `react 0 ${drafts}`,
    'redis-client': `redis 0 ${roles('developer', 'debugger', 'reviewers')}`,
    'typescript-code': `typescript 0 ${all}`,
    'vitest-tests': `vitest 0 ${all}`,
  });
});

// The env of pnpm reaches the compose as written, not joined to the folder of the module, and
// the launch of Claude Code has each variable as a default.
test('a compose with pnpm sets the pnpm store to /tmp/pnpm-store for the launch', () => {
  const report = readJson(path.join(composed(), '.qory/harness-report.json'));
  const names = ['npm_config_store_dir', 'pnpm_config_store_dir'];
  for (const name of names) assert.equal(report.env[name], '/tmp/pnpm-store', name);
  assert.deepEqual(report.launch_env.claude.filter((one) => names.includes(one.name)),
    names.map((name) => ({ name, value: '/tmp/pnpm-store', from: 'module pnpm',
      fixed: false })));
});

// call runs the checks script in this process, with <home>/claude/plugin, the runtime plugin
// folder that the compose writes for Claude Code, so that it reads the home of the compose,
// and returns the exit status and the lines of stdout.
let runs = 0;
// walled stands for the wall of a run, which the verb command needs, and more is added to the
// environment. Calls that give the same artifacts share that artifact folder.
function call(argv, { cwd = composed(), walled = false, more = {},
  artifacts = path.join(tmp, `artifacts-${++runs}`) } = {}) {
  fs.mkdirSync(path.join(artifacts, '.reports'), { recursive: true });
  let out = '';
  let err = '';
  const first = watch();
  const env = { ...process.env, HOME: tmp, XDG_CONFIG_HOME: tmp, GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null', ...more };
  delete env.QORY_HARNESS_HOME;
  const status = main(argv, { cwd, artifacts: [artifacts], env, firstLine: first.firstLine,
    plugin: path.join(home(), 'claude/plugin'), walled: () => walled,
    out: { write: (text) => { out += text; } }, err: { write: (text) => { err += text; } } });
  first.check(status, err);
  return { status, out, err, lines: out.split('\n').filter(Boolean) };
}

// picked returns the role notes that agent gets for file, a path or a list of paths, and the
// count left out. With artifacts, the start is recorded in that artifact folder. With ranked,
// the call passes --ranked, as the workflow of the checks does.
function picked(agent, file, artifacts, ranked = false) {
  const list = path.join(tmp, `files-${++runs}.txt`);
  fs.writeFileSync(list, [].concat(file).map((one) => `${one}\n`).join(''));
  const result = call(['notes', agent, '--files', list, ...(ranked ? ['--ranked'] : [])],
    artifacts ? { artifacts } : {});
  assert.equal(result.status, 0, result.out + result.err);
  const names = result.lines.map((line) => /^Role note: ([a-z0-9-]+) /.exec(line))
    .filter(Boolean).map((match) => match[1]);
  const left = /: \d+ role notes?, (\d+) left out\.$/m.exec(result.out);
  return [names, left ? Number(left[1]) : null];
}

// Each case lists the role notes that match a file for an agent. The start gets the first 3 of
// them in the order of role-notes.json, which qory sets, and lists the others as left out.
test('sample files get the role notes of their tools', () => {
  const order = readJson(path.join(home(), 'role-notes.json')).notes.map((note) => note.name);
  for (const [agent, file, names] of [
    ['software-developer', 'app/orders/page.tsx',
      ['nextjs-code', 'react-components', 'typescript-code']],
    // Four role notes match, so the start gets 3 and leaves 1 out.
    ['software-developer', 'app/orders/page.test.tsx',
      ['nextjs-code', 'react-components', 'typescript-code', 'vitest-tests']],
    ['software-debugger', 'db/schema.ts',
      ['drizzle-migrations', 'postgresql-changes', 'typescript-code']],
    ['software-developer', 'lib/redis.ts', ['redis-client', 'typescript-code']],
    ['acceptance-check-writer', 'e2e/orders.spec.ts', ['playwright-tests', 'typescript-code']],
    ['acceptance-check-writer', 'lib/redis.ts', ['typescript-code']],
    ['build-planner', 'package.json', ['nextjs-build-plan', 'pnpm-packages']],
    // The three notes on package.json are all that the writers of Explore and Shape get, so
    // pnpm-packages is never left out.
    ['proposal-writer', 'package.json', ['nextjs-build-plan', 'pnpm-packages', 'react-packages']],
    ['proposal-reviewer', 'pnpm-lock.yaml', ['pnpm-packages']],
    ['spec-writer', 'package.json', ['nextjs-build-plan', 'pnpm-packages', 'react-packages']],
    ['code-explorer', 'package.json', ['nextjs-exploring']],
    ['data-reviewer', 'drizzle/0001_orders.sql', ['drizzle-migrations', 'postgresql-changes']],
    ['nextjs-reviewer', 'app/orders/actions.ts', ['nextjs-code', 'typescript-code']],
  ]) {
    const expected = order.filter((name) => names.includes(name));
    assert.equal(expected.length, names.length, `${agent}: ${file}: a note is not in the index`);
    assert.deepEqual(picked(agent, file), [expected.slice(0, 3), Math.max(names.length - 3, 0)],
      `${agent}: ${file}`);
  }
});

// The workflow lists the check paths first and passes --ranked, so the check writer and
// check-reviewer get the note of the check's test tool, also when the code files after it
// match more notes.
test('the check writer and check-reviewer get the note of the test tool of a check', () => {
  const files = ['tests/e2e/orders.spec.ts', 'app/orders/page.tsx', 'app/orders/actions.ts'];
  for (const agent of ['acceptance-check-writer', 'check-reviewer']) {
    assert.deepEqual(picked(agent, files, undefined, true),
      [['playwright-tests', 'typescript-code', 'nextjs-code'], 1], agent);
  }
  // With the code files first, the note of the test tool is the one left out.
  assert.deepEqual(picked('acceptance-check-writer', [...files.slice(1), files[0]], undefined,
    true), [['nextjs-code', 'react-components', 'typescript-code'], 1]);
  // The start of a developer or a reviewer of a change passes no --ranked, so the order of its
  // files does not matter: it keeps the notes in the order of the stack, react among them.
  for (const agent of ['software-developer', 'nextjs-reviewer']) {
    const [first, left] = picked(agent, files);
    assert.ok(first.includes('react-components'), `${agent}: ${first}`);
    assert.deepEqual(picked(agent, [...files.slice(1), files[0]]), [first, left], agent);
  }
});

// Explore and Shape run notes with --tree for the proposal writer, the proposal reviewer and
// the spec writer: in a checkout of a pnpm app with Next.js, each gets the three notes on
// package.json, and none is left out.
test('the writers and the reviewer of Explore and Shape get the notes on packages', () => {
  const cwd = checkoutWith('package.json', 'pnpm-lock.yaml', 'app/page.tsx');
  const inputs = path.join(tmp, `inputs-${++runs}.json`);
  fs.writeFileSync(inputs, JSON.stringify({ ticket: { title: 'Move the framework' },
    target: { system: 'example.com', path: 'example-org/web' } }));
  for (const agent of ['proposal-writer', 'proposal-reviewer', 'spec-writer']) {
    const result = call(['notes', agent, '--tree', '--inputs', inputs], { cwd });
    assert.equal(result.status, 0, result.out + result.err);
    const names = result.lines.map((line) => /^Role note: ([a-z0-9-]+) /.exec(line))
      .filter(Boolean).map((match) => match[1]).sort();
    assert.deepEqual(names, ['nextjs-build-plan', 'pnpm-packages', 'react-packages'], agent);
    assert.match(result.out, /: 3 role notes, 0 left out\.$/m, agent);
  }
});

// checkoutWith returns a new git checkout that tracks files, each empty.
function checkoutWith(...files) {
  const dir = path.join(tmp, `checkout-${++runs}`);
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' };
  execFileSync('git', ['init', '-q', dir], { env });
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), '');
  }
  execFileSync('git', ['add', '-A'], { cwd: dir, env });
  return dir;
}

// commandLines returns the lines of the verb commands in a checkout with files.
function commandLines(...files) {
  const result = call(['commands'], { cwd: checkoutWith(...files) });
  assert.equal(result.status, 0, result.out + result.err);
  return result.lines;
}

const vitestLine = (run) => `${run} vitest run --reporter=default --reporter=junit ` +
  '--outputFile.junit=node_modules/.cache/qory/junit.xml';
const JUNIT = 'node_modules/.cache/qory/junit.xml | junit | none';
const TESTS = '`**/*.test.ts`, `**/*.test.tsx`';
const SPECS = `${SPEC_GLOBS.map((glob) => `\`${glob}\``).join(', ')} | ${PLAYWRIGHT_JUNIT} | junit | none`;

// expectedLines returns the lines of the verb for the package manager whose commands start
// with run. The targeted lines come in the order of the modules in qory.yaml: playwright, then
// vitest. The change command image of images follows, which applies to every checkout, and
// the change commands of the package manager.
const IMAGE_LINE = 'change | image | sh {module}/resize-image.sh | module: images';
// The lines of package-managers for the package managers of MANAGERS.
const managerLines = (run) => ({
  [PNPM]: ['update-pnpm | pnpm update --recursive --lockfile-only --store-dir /tmp/pnpm-store',
    'lock-pnpm | pnpm install --lockfile-only --ignore-scripts --store-dir /tmp/pnpm-store'],
  npx: ['lock-npm | npm install --package-lock-only --ignore-scripts'],
  yarn: ['lock-yarn | yarn install'],
}[run].map((line) => `change | ${line} | module: package-managers`));
// run is the package manager of the check rows, and managers those of the lockfiles.
const expectedLines = (run, managers = [run]) => [
  `targeted | ${playwrightLine(run)} | ${SPECS} | module: playwright`,
  `targeted | ${vitestLine(run)} | ${TESTS} | ${JUNIT} | module: vitest`,
  `serve | ${run} next dev | none | none | none | none | module: nextjs`,
  'App address: http://localhost:3000',
  IMAGE_LINE,
  ...managers.flatMap(managerLines),
  ...(run === PNPM ? ['change | add | pnpm add | module: pnpm'] : []),
];

test('the verb commands prints the rows of the package manager of the checkout', () => {
  assert.deepEqual(commandLines('pnpm-lock.yaml', 'eslint.config.mjs', 'a.test.ts'),
    expectedLines(PNPM));
  assert.deepEqual(commandLines('package-lock.json', '.eslintrc.json'), expectedLines('npx'));
  assert.deepEqual(commandLines('yarn.lock', 'eslint.config.js'), expectedLines('yarn'));
  // With two lockfiles, the first row of each kind whose when applies counts: pnpm, then npm.
  // The change commands of each lockfile are there.
  assert.deepEqual(commandLines('yarn.lock', 'package-lock.json', 'pnpm-lock.yaml',
    '.eslintrc.cjs'), expectedLines(PNPM, [PNPM, 'npx', 'yarn']));
  assert.deepEqual(commandLines('yarn.lock', 'package-lock.json', '.eslintrc.cjs'),
    expectedLines('npx', ['npx', 'yarn']));
  // With no lockfile, no module offers a check command.
  assert.deepEqual(commandLines('package.json'), [IMAGE_LINE, 'No module offers check commands.']);
});

// The test files of usual layouts: Playwright specs in e2e/ or tests/, and Vitest tests beside
// the code or in tests/.
const LAYOUTS = ['e2e/orders.spec.ts', 'e2e/orders/list.spec.ts', 'tests/home.spec.ts',
  'apps/web/e2e/login.spec.ts', 'e2e/cart.spec.js', 'tests/search.spec.mjs',
  'src/lib/total.test.ts', 'src/components/Cart.test.tsx', 'tests/unit/total.test.ts',
  'app/orders/page.test.tsx'];

test('no test file of a usual layout matches the tests of vitest and of playwright', () => {
  const { LIBRARY } = require(path.join(WORKFLOW, 'lib/registry.cjs'));
  const { sharedFile } = require(path.join(SOFTWARE, 'lib/check-commands.cjs'))(LIBRARY);
  const tests = (name) => readJson(path.join(PLUGINS, name, 'check-commands.json'))
    .find((row) => row.kind === 'targeted').tests;
  const lists = [tests('vitest'), tests('playwright')];
  assert.equal(sharedFile(lists, LAYOUTS), null);
  // Each file matches one of the two: the specs playwright, the other tests vitest.
  const { compileGlobs, matchesAny } = LIBRARY.globs;
  const [unit, browser] = lists.map((list) => compileGlobs(list));
  assert.deepEqual(LAYOUTS.map((file) => matchesAny(browser, file) ? 'playwright'
    : matchesAny(unit, file) ? 'vitest' : 'none'), [...Array(6).fill('playwright'),
    ...Array(4).fill('vitest')]);
  // The check finds a shared file when there is one: e2e/** would take e2e/x.test.ts too.
  assert.deepEqual(sharedFile([tests('vitest'), ['e2e/**']], ['e2e/x.test.ts']),
    { at: [0, 1], path: 'e2e/x.test.ts' });
  // The verb prints both targeted lines for a checkout with these files, and needs no pick.
  assert.deepEqual(commandLines('pnpm-lock.yaml', 'eslint.config.mjs', ...LAYOUTS),
    expectedLines(PNPM));
});

test('the surface rules of nextjs map routes, pages and screens', () => {
  const list = path.join(tmp, 'surfaces.txt');
  fs.writeFileSync(list, ['app/orders/route.ts', 'pages/api/orders.ts', 'src/pages/api/users.ts',
    'app/orders/page.tsx', 'app/not-found.jsx', 'pages/index.tsx', 'src/pages/orders.tsx',
    'components/AddressField.tsx', 'e2e/pages/LoginPage.ts', ''].join('\n'));
  const result = call(['surfaces', '--files', list]);
  assert.equal(result.status, 0, result.out + result.err);
  // Next.js reads pages only from pages/ and src/pages/ at the top, so a folder named pages
  // elsewhere, such as the page objects of browser tests, is unknown.
  assert.deepEqual(result.lines, [
    'Surface: program-interface, from the rules of nextjs: 3 files of the change.',
    'Surface: browser-screens, from the rules of nextjs: 4 files of the change.',
    'Unknown: components/AddressField.tsx: no surface rule matches it.',
    'Unknown: e2e/pages/LoginPage.ts: no surface rule matches it.',
    'Checked 9 files of the change against the surface rules of 1 module: 2 unknown.',
  ]);
});

test('pnpm offers add, and drizzle offers generate, with pnpm only', () => {
  const [add, ...more] = readJson(path.join(PLUGINS, 'pnpm/change-commands.json'));
  assert.deepEqual({ ...add, arguments: { ...add.arguments, pattern: undefined } }, {
    name: 'add', when: ['pnpm-lock.yaml'], command: 'pnpm add',
    spellings: ['add', 'install', 'i'], arguments: { pattern: undefined, max: 5 },
    writes: ['package.json', '**/package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'] });
  assert.deepEqual(more, []);
  assert.deepEqual(readJson(path.join(PLUGINS, 'drizzle/change-commands.json')), [{
    name: 'generate', when: ['pnpm-lock.yaml', 'drizzle.config.*'],
    command: `${PNPM} drizzle-kit generate`,
    spellings: ['exec drizzle-kit generate', 'drizzle-kit generate'],
    writes: ['drizzle/**'] }]);
});

// Each package manager of package-managers: the files of a checkout, the names that it offers,
// arguments that its update takes and refuses, and direct calls that the guard denies, each
// with the name to use.
const PACKAGE_MANAGERS = [
  { files: ['pnpm-lock.yaml'], names: ['update-pnpm', 'lock-pnpm'],
    takes: ['react', '@types/node@^22'], refuses: ['./a', 'user/repo', 'a@npm:b'],
    denies: [['pnpm up react', 'update-pnpm'], ['pnpm --filter web update', 'update-pnpm']] },
  { files: ['package-lock.json'], names: ['lock-npm'],
    denies: [['npm install', 'lock-npm'], ['npm i react', 'lock-npm'],
      ['npm update', 'lock-npm']] },
  { files: ['yarn.lock', '.yarnrc.yml'], names: ['update-yarn', 'lock-yarn'],
    takes: ['react@19.1.0'], refuses: ['react@file:../a'],
    denies: [['yarn up react', 'update-yarn'], ['yarn install', 'lock-yarn']] },
  { files: ['yarn.lock'], names: ['lock-yarn'], denies: [['yarn upgrade', 'lock-yarn']] },
  { files: ['bun.lock'], names: ['update-bun', 'lock-bun'], takes: ['zod@4'],
    refuses: ['https://registry.example/a.tgz'],
    denies: [['bun update zod', 'update-bun'], ['bun i', 'lock-bun']] },
  { files: ['bun.lockb'], names: ['update-bun', 'lock-bun'] },
  { files: ['uv.lock'], names: ['update-uv', 'lock-uv'], max: 1,
    takes: ['httpx==0.28.1', 'ruamel.yaml', 'Django'],
    refuses: ['httpx>=1', './a', 'git+https://example.com/a'],
    denies: [['uv lock --upgrade-package httpx', 'update-uv'], ['uv lock', 'lock-uv']] },
  { files: ['poetry.lock'], names: ['update-poetry', 'lock-poetry'], takes: ['zope.interface'],
    refuses: ['httpx==1', './a'],
    denies: [['poetry update', 'update-poetry'], ['poetry lock', 'lock-poetry']] },
  { files: ['go.mod'], names: ['update-go', 'lock-go'],
    takes: ['github.com/BurntSushi/toml@v1.4.0', 'golang.org/x/text', 'go@1.25.0',
      'toolchain@go1.25.0'],
    refuses: ['golang.org/x/text@none', './a', 'https://example.com/a'],
    denies: [['go get example.com/a', 'update-go'], ['go mod tidy', 'lock-go'],
      ['go mod vendor', 'lock-go']] },
  { files: ['Cargo.lock'], names: ['update-cargo', 'lock-cargo'], takes: ['serde', 'rand@0.8.5'],
    refuses: ['https://example.com/a#b'], denies: [['cargo update', 'update-cargo']] },
  { files: ['Gemfile.lock'], names: ['update-bundler', 'lock-bundler'],
    takes: ['rails', 'net-http'], refuses: ['./a'],
    denies: [['bundle update rails', 'update-bundler'], ['bundle lock', 'lock-bundler']] },
  { files: ['composer.lock'], names: ['update-composer', 'lock-composer'],
    takes: ['monolog/monolog', 'symfony/console:7.1.2', 'a/b:^3.0'],
    refuses: ['monolog', 'a/b:dev-main'], denies: [['composer update', 'update-composer']] },
  { files: ['mix.lock'], names: ['update-mix', 'lock-mix'], takes: ['phoenix_live_view'],
    refuses: ['../a'],
    denies: [['mix deps.update jason', 'update-mix'], ['mix deps.get', 'lock-mix'],
      ['mix deps.unlock --unused', 'lock-mix']] },
];

test('package-managers offers the commands of each lockfile, with the packages they take', () => {
  // Catches: a manager with no command, a source outside the registry as an argument, and a
  // direct call that the guard misses, as when the command of a row starts with an option.
  const rows = readJson(path.join(PLUGINS, 'package-managers/change-commands.json'));
  const { rowFor, offeredLines, argumentProblem, changeRefused } = changes(['package-managers']);
  const offered = (files) => offeredLines('x', files).map((line) => line.split(' | ')[1]);
  const listed = new Set();
  for (const { files, names, takes = [], refuses = [], max = 5, denies = [] } of
    PACKAGE_MANAGERS) {
    assert.deepEqual(offered(files), names, files.join(' '));
    for (const name of names) {
      listed.add(name);
      const { found } = rowFor([{ name: 'package-managers', folder: 'x', rows }], files, name);
      // A lock row takes no argument, and each row writes a file that its when matches.
      assert.equal(Boolean(found.row.arguments), name.startsWith('update-'), name);
      assert.ok(found.row.when.some((one) => found.row.writes.includes(one)), name);
      if (!found.row.arguments) continue;
      assert.equal(found.row.arguments.max, max, name);
      for (const one of takes) assert.equal(argumentProblem(found, [one], []), null, one);
      for (const one of refuses) assert.notEqual(argumentProblem(found, [one], []), null, one);
    }
    for (const [text, name] of denies) {
      assert.match(changeRefused({ command: text, main: true, agent: null,
        io: () => ({ plugin: 'x' }), words: () => [text.split(' ')] }) || '',
      new RegExp(`^Run checks\\.cjs command ${name} in place of `), text);
    }
  }
  assert.deepEqual([...listed].sort(), [...new Set(rows.map((row) => row.name))].sort());
  // A lock row of Go writes vendor/ only when the project commits it.
  const lockGo = (...files) => rowFor([{ name: 'x', folder: 'x', rows }], files, 'lock-go')
    .found.row;
  assert.equal(lockGo('go.mod').command, 'go mod tidy');
  const vendored = lockGo('go.mod', 'vendor/modules.txt');
  assert.deepEqual([vendored.command, vendored.writes], ['go mod tidy && go mod vendor',
    ['go.mod', 'go.sum', 'vendor/**']]);
  // Two lockfiles get the commands of both, and one below the top folder gets none.
  assert.deepEqual(offered(['Gemfile.lock', 'yarn.lock']),
    ['lock-yarn', 'update-bundler', 'lock-bundler']);
  assert.deepEqual(offered(['web/package-lock.json']), []);
  // The commands of a project's install and build stay open.
  for (const text of ['npm ci', 'npm run build', 'bundle install', 'composer install', 'uv sync',
    'poetry install', 'go build ./...', 'cargo build']) {
    assert.equal(changeRefused({ command: text, main: true, agent: null,
      io: () => ({ plugin: 'x' }), words: () => [text.split(' ')] }), null, text);
  }
});

// changes returns lib/change-commands.cjs with the rows of names, pnpm and drizzle by default,
// as the composed modules.
function changes(names = ['pnpm', 'drizzle']) {
  const { LIBRARY } = require(path.join(WORKFLOW, 'lib/registry.cjs'));
  const lib = require(path.join(SOFTWARE, 'lib/check-commands.cjs'))(LIBRARY);
  const modules = names.map((name) => ({ name,
    rows: readJson(path.join(PLUGINS, name, 'change-commands.json')) }));
  return require(path.join(SOFTWARE, 'lib/change-commands.cjs'))({ ...LIBRARY,
    applies: lib.applies, fileLabel: lib.fileLabel, CHANGE_FILE: 'change-commands.json',
    moduleRows: () => modules });
}

// A package of the registry with a version, range or tag passes. A URL, a git address, a
// path, a tarball and a protocol such as file:, link:, workspace: or npm: do not, as pnpm
// reads each of them as another source.
test('the pattern of add takes a registry name with a version and refuses other sources', () => {
  const { argumentProblem } = changes();
  const [addRow] = readJson(path.join(PLUGINS, 'pnpm/change-commands.json'));
  const [updateRow] = readJson(path.join(PLUGINS, 'package-managers/change-commands.json'));
  const add = { module: 'pnpm', row: addRow };
  const update = { module: 'package-managers', row: updateRow };
  for (const one of ['zod', 'zod@3.23.8', 'next@16.5.0', '@scope/pkg@^1.2.0', 'react@latest',
    'react@^19.1.0',
    '@types/node', '@types/node@~22.5', 'next@15.0.0-canary.3', 'lodash.merge', 'x@1.x',
    'a@>=1.2', 'a@^1||^2', 'drizzle-kit@*']) {
    assert.equal(argumentProblem(add, [one], []), null, one);
  }
  assert.equal(argumentProblem(add, ['a', 'b', 'c', 'd', 'e'], []), null);
  // One of each other source: a URL, git, a git host, the short form of a git host, file:,
  // link:, workspace:, an alias and a path; then more ways to write them.
  for (const one of ['http://registry.example/a', 'https://registry.example/a.tgz',
    'git://example.com/a/b.git', 'git+ssh://git@example.com/a/b.git', 'git+https://example.com/a',
    'github:user/repo', 'user/repo', 'file:../a', 'link:../a', 'workspace:*', 'a@workspace:*',
    'alias@npm:react', './pkg', '../pkg', '/abs/pkg', '~/pkg', 'pkg.tgz', 'pkg.tar',
    'a@1.0.0.tgz', 'a@./x', 'a@.1', 'a@user/repo', 'a@1.0 <2', 'c:pkg', 'React', '@scope',
    '@scope/', 'a@', 'a'.repeat(251)]) {
    assert.match(argumentProblem(add, [one], []) || '',
      /^Give command add arguments that match the pattern of its row\.\n/, one.slice(0, 40));
  }
  assert.match(argumentProblem(add, ['a', 'b', 'c', 'd', 'e', 'f'], []) || '',
    /^Give command add at most 5 arguments\.\n/);
  // update-pnpm takes no argument, which moves every package within the ranges of
  // package.json, or packages as add takes them, and refuses what add refuses.
  for (const list of [[], ['next'], ['next@^16'], ['next@16.5.0', '@types/node']]) {
    assert.equal(argumentProblem(update, list, []), null, list.join(' '));
  }
  for (const one of ['https://registry.example/a.tgz', 'github:user/repo', 'user/repo',
    'file:../a', 'link:../a', 'workspace:*', 'next@npm:react', './pkg', '/abs/pkg']) {
    assert.match(argumentProblem(update, [one], []) || '',
      /^Give command update-pnpm arguments that match the pattern of its row\.\n/, one);
  }
  assert.match(argumentProblem(update, ['a', 'b', 'c', 'd', 'e', 'f'], []) || '',
    /^Give command update-pnpm at most 5 arguments\.\n/);
});

test('the guard denies pnpm add, install and drizzle-kit generate, and no check row',
  () => {
  const { changeRefused } = changes();
  const ask = (words, main = true, agent = null) => changeRefused({ command: words.join(' '),
    main, agent, io: () => ({ plugin: 'x' }), words: () => [words] });
  // The command of a row is the plain pnpm call, so the developer who runs it directly is
  // denied too, and the deny names that command.
  assert.equal((ask(['pnpm', 'add', 'x'], false, 'software-developer') || '').split('\n')[0],
    'Run checks.cjs command add in place of pnpm add.');
  for (const [words, name] of [
    [['pnpm', 'add', 'react'], 'add'], [['pnpm', 'install', 'react'], 'add'],
    [['pnpm', 'i'], 'add'], [['pnpm', 'install', '--frozen-lockfile'], 'add'],
    [['pnpm', '-w', 'add', 'react'], 'add'], [['/usr/local/bin/pnpm', 'add', 'react'], 'add'],
    [['pnpm', 'exec', 'drizzle-kit', 'generate'], 'generate'],
    [['pnpm', 'drizzle-kit', 'generate', '--config', 'drizzle.config.ts'], 'generate'],
    [[...PNPM.split(' '), 'drizzle-kit', 'generate'], 'generate'],
  ]) {
    assert.match(ask(words) || '', new RegExp(`^Run checks\\.cjs command ${name} in place of `),
      words.join(' '));
  }
  const checkRows = ['nextjs', 'vitest', 'playwright'].flatMap((name) =>
    readJson(path.join(PLUGINS, name, 'check-commands.json'))).map((row) => row.command);
  // The guard reads the words right after pnpm, its options and the values that may follow
  // them, so a word of a row later in the command is no run. The hook passes the words of the
  // program without the NAME=value words before it, as commandWords of tool-guard.cjs does,
  // so the test strips them too.
  const program = (words) => words.slice(words.findIndex((word) =>
    !/^[A-Za-z_][A-Za-z0-9_]*=/.test(word)));
  for (const command of [...checkRows, 'pnpm exec drizzle-kit migrate', 'pnpm list',
    'pnpm exec playwright install', 'pnpm --filter web exec playwright install',
    'git add package.json']) {
    assert.equal(ask(program(command.split(' '))), null, command);
  }
  assert.equal(program(['A=1', 'B=2', 'pnpm', 'list'])[0], 'pnpm');
  // An option with its value in the next word comes before the words of a row.
  for (const [words, name] of [[['pnpm', '--filter', 'web', 'add', 'x'], 'add'],
    [['pnpm', '-C', 'dir', 'install'], 'add']]) {
    assert.match(ask(words) || '', new RegExp(`^Run checks\\.cjs command ${name} in place of `),
      words.join(' '));
  }
  // The row of image runs sh with the script of its module: no other call of sh is a run of
  // it, and a direct call of the script names no {module}, so the guard denies none of them.
  const images = changes(['images']);
  const direct = (words) => images.changeRefused({ command: words.join(' '), main: false,
    agent: 'software-developer', io: () => ({ plugin: 'x' }), words: () => [words] });
  for (const words of [['sh', '-c', 'echo x'], ['sh', 'scripts/build.sh'],
    ['sh', '/opt/qory/harness/modules/images/resize-image.sh', 'a.png', 'b.png', '1', '1'],
    ['ffmpeg', '-i', 'a.png', 'b.png']]) {
    assert.equal(direct(words), null, words.join(' '));
  }
});

// A stand-in for pnpm that writes its arguments to FAKE_PNPM_LOG, and the files of add, update,
// install or drizzle-kit generate.
function fakePnpm() {
  const bin = path.join(tmp, `bin-${++runs}`);
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'pnpm'), [`#!${process.execPath}`,
    "const fs = require('node:fs');",
    'const args = process.argv.slice(2);',
    'fs.writeFileSync(process.env.FAKE_PNPM_LOG, JSON.stringify(args));',
    "if (args[0] === 'add') {",
    "  fs.writeFileSync('package.json', JSON.stringify({ dependencies: args.slice(1) }));",
    "  fs.writeFileSync('pnpm-lock.yaml', args.slice(1).join('\\n'));",
    "} else if (args[0] === 'update' || args[0] === 'install') {",
    "  fs.writeFileSync('pnpm-lock.yaml', args.join(' '));",
    "} else if (args.includes('generate')) {",
    "  fs.mkdirSync('drizzle/meta', { recursive: true });",
    "  fs.writeFileSync('drizzle/0000_orders.sql', 'create table orders ();');",
    "  fs.writeFileSync('drizzle/meta/_journal.json', '{}');",
    '}'].join('\n'), { mode: 0o755 });
  return bin;
}

test('the verb command runs add, update-pnpm, lock-pnpm and generate, their words first', () => {
  const bin = fakePnpm();
  const log = path.join(tmp, `pnpm-args-${++runs}.json`);
  const inputs = path.join(tmp, `inputs-${++runs}.json`);
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {} } }));
  const checkout = checkoutWith('pnpm-lock.yaml', 'package.json', 'drizzle.config.ts',
    'db/schema.ts');
  const run = (...argv) => call(['command', ...argv, '--inputs', inputs], { cwd: checkout,
    walled: true, more: { PATH: `${bin}${path.delimiter}${process.env.PATH}`,
      FAKE_PNPM_LOG: log } });
  const add = run('add', 'react@^19', '@types/node');
  assert.equal(add.status, 0, add.out + add.err);
  assert.equal(add.lines.at(-1), 'Ran command add of pnpm: green, 2 paths changed.');
  assert.deepEqual(readJson(log), ['add', 'react@^19', '@types/node']);
  const update = run('update-pnpm', 'react@19.1.0');
  assert.equal(update.status, 0, update.out + update.err);
  assert.equal(update.lines.at(-1),
    'Ran command update-pnpm of package-managers: green, 1 path changed.');
  assert.deepEqual(readJson(log), ['update', '--recursive', '--lockfile-only', '--store-dir',
    '/tmp/pnpm-store', 'react@19.1.0']);
  const lock = run('lock-pnpm');
  assert.equal(lock.status, 0, lock.out + lock.err);
  assert.equal(lock.lines.at(-1),
    'Ran command lock-pnpm of package-managers: green, 1 path changed.');
  assert.deepEqual(readJson(log), ['install', '--lockfile-only', '--ignore-scripts',
    '--store-dir', '/tmp/pnpm-store']);
  const generate = run('generate');
  assert.equal(generate.status, 0, generate.out + generate.err);
  assert.equal(generate.lines.at(-1), 'Ran command generate of drizzle: green, 2 paths changed.');
  assert.deepEqual(readJson(log), ['--config.verify-deps-before-run=false', 'exec',
    'drizzle-kit', 'generate']);
  // Wrong arguments exit 2 before pnpm runs.
  fs.writeFileSync(log, '[]');
  for (const [argv, line] of [
    [['add', 'user/repo'], 'Give command add arguments that match the pattern of its row.'],
    [['add', 'file:../pkg'], 'Give command add arguments that match the pattern of its row.'],
    [['generate', 'orders'], 'Give command generate no argument: its row takes none.'],
  ]) {
    const got = run(...argv);
    assert.equal(got.status, 2, got.out + got.err);
    assert.ok(got.out.includes(line), `${argv.join(' ')}: ${got.out}`);
  }
  assert.deepEqual(readJson(log), []);
  // A name that no module offers lists the names that the modules offer for the checkout.
  const other = run('migrate');
  assert.equal(other.status, 3, other.out + other.err);
  assert.ok(`${other.out}${other.err}`.includes(
    'Give command a name that a module offers: add, generate, image, lock-pnpm, update-pn'),
  other.out + other.err);
  // With pnpm-lock.yaml alone, pnpm offers add, and drizzle offers no generate,
  // as its when needs drizzle.config.* too. images offers image in every checkout.
  const plain = call(['command', 'migrate', '--inputs', inputs],
    { cwd: checkoutWith('pnpm-lock.yaml', 'package.json'), walled: true });
  assert.equal(plain.status, 3, plain.out + plain.err);
  assert.ok(`${plain.out}${plain.err}`.includes(
    'Give command a name that a module offers: add, image, lock-pnpm, update-pnpm.'),
  plain.out + plain.err);
  // With npm, no module offers add.
  const npm = call(['command', 'add', 'react', '--inputs', inputs],
    { cwd: checkoutWith('package-lock.json', 'package.json'), walled: true });
  assert.equal(npm.status, 3, npm.out + npm.err);
  assert.ok(`${npm.out}${npm.err}`.includes(
    'Give command a name that a module offers: image, lock-npm.'), npm.out + npm.err);
});

// The ffmpeg on the PATH, for the command image of images.
const FFMPEG = execFileSync('sh', ['-c', 'command -v ffmpeg || true'], { encoding: 'utf8' })
  .trim();

test('images offers image in every checkout, which runs its script with ffmpeg',
  { skip: !FFMPEG && 'ffmpeg is not on the PATH' }, () => {
  const checkout = checkoutWith('logo.png');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-f', 'lavfi', '-i',
    'color=c=red:s=8x4', '-frames:v', '1', '-y', path.join(checkout, 'logo.png')]);
  assert.deepEqual(commandLines('README.md').filter((line) => line.startsWith('change | ')),
    [IMAGE_LINE]);
  const fetched = path.join(tmp, `fetched-${++runs}`);
  const inputs = path.join(tmp, `inputs-${++runs}.json`);
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {},
    fetch: [`touch ${fetched}`] } }));
  const run = (...argv) => call(['command', 'image', ...argv, '--inputs', inputs],
    { cwd: checkout, walled: true });
  const made = run('logo.png', 'logo-small.png', '3', '1');
  assert.equal(made.status, 0, made.out + made.err);
  assert.equal(made.lines.at(-1), 'Ran command image of images: green, 1 path changed.');
  const data = fs.readFileSync(path.join(checkout, 'logo-small.png'));
  assert.deepEqual([data.readUInt32BE(16), data.readUInt32BE(20)], [3, 1]);
  // The output matches no glob of when, so no fetch command runs.
  assert.equal(fs.existsSync(fetched), false);
  // The script refuses a path outside the checkout, and the call is red.
  const outside = run('logo.png', '../logo.png', '3', '1');
  assert.equal(outside.status, 1, outside.out + outside.err);
  assert.equal(fs.existsSync(path.join(path.dirname(checkout), 'logo.png')), false);
  // The pattern of the row refuses a word with a colon before the script runs.
  assert.equal(run('logo.png', 'file:x.png', '3', '1').status, 2);
});
