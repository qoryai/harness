// Tests of the technology modules typescript, react, nextjs, pnpm, vitest, playwright, drizzle,
// postgresql and redis: their manifests and exports, their check-commands.json and
// surface-rules.json against the schemas, the example report of nextjs-reviewer against qory's
// review report schema, and a compose of all nine with the software stack: the members of
// agents/reviewers, the rows of role-notes.json, the role notes that sample files get, the
// lines of the verb commands and of the verb surfaces. scripts/check.sh runs them, with QORY
// and QORY_SOURCE set.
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
const WORKFLOW = path.join(MODULES, 'core/skills/running-a-workflow');
const { main } = require(path.join(WORKFLOW, 'checks.cjs'));
const schema = require(path.join(WORKFLOW, 'lib/schema.cjs'));
const { watch } = require('./first-line.js');

// The nine modules, in the order that the compose of the tests lists them in qory.yaml.
const TECHNOLOGY = ['drizzle', 'postgresql', 'redis', 'playwright', 'vitest', 'pnpm', 'nextjs',
  'react', 'typescript'];

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'technology-modules-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

test('each technology module has a manifest with its name and no egress, and is exported', () => {
  const exported = /^ {2}modules: \[([^\]]*)\]/m.exec(fs.readFileSync(path.join(ROOT, 'qory.yaml'),
    'utf8'))[1].split(',').map((one) => one.trim());
  for (const name of TECHNOLOGY) {
    const manifest = fs.readFileSync(path.join(MODULES, name, 'qory-module.yaml'), 'utf8');
    assert.match(manifest, new RegExp(`^name: ${name}$`, 'm'), name);
    assert.match(manifest, /^egress: \[\]$/m, name);
    assert.ok(exported.includes(name), `qory.yaml exports no module ${name}`);
  }
  // Only nextjs provides an agent: one member of the group reviewers.
  for (const name of TECHNOLOGY) {
    const manifest = fs.readFileSync(path.join(MODULES, name, 'qory-module.yaml'), 'utf8');
    assert.equal(/^provides:/m.test(manifest), name === 'nextjs', name);
  }
  assert.match(fs.readFileSync(path.join(MODULES, 'nextjs/qory-module.yaml'), 'utf8'),
    /^provides:\n {2}agents:\n {4}reviewers: \[nextjs-reviewer\]$/m);
});

test('each check-commands.json and surface-rules.json of a module passes its schema', () => {
  const commands = schema.load(path.join(MODULES,
    'software-factory/skills/running-a-software-workflow/schemas'), 'check-commands');
  const rules = schema.load(path.join(WORKFLOW, 'schemas'), 'surface-rules');
  const found = { commands: [], rules: [] };
  for (const name of fs.readdirSync(MODULES)) {
    for (const [kind, file, loaded] of [['commands', 'check-commands.json', commands],
      ['rules', 'surface-rules.json', rules]]) {
      const full = path.join(MODULES, name, file);
      if (!fs.existsSync(full)) continue;
      found[kind].push(name);
      assert.deepEqual(schema.errors(loaded, readJson(full), `${name}/${file}`), [], full);
    }
  }
  assert.deepEqual(found.commands.sort(), ['nextjs', 'typescript', 'vitest']);
  assert.deepEqual(found.rules, ['nextjs']);
  assert.deepEqual(readJson(path.join(MODULES, 'nextjs/surface-rules.json')).screens,
    ['browser-screens']);
});

// The package managers of the rows: the lockfile that a row's when has, and the prefix of its
// command, in the order of the rows of each kind.
const MANAGERS = [['pnpm-lock.yaml', 'pnpm exec'], ['package-lock.json', 'npx'], ['yarn.lock', 'yarn']];

test('each module has one row set per package manager, pnpm first', () => {
  const rows = (name) => readJson(path.join(MODULES, name, 'check-commands.json'))
    .map((row) => `${row.kind} ${row.when.join(',')} ${row.command}`);
  assert.deepEqual(rows('typescript'), [
    ...MANAGERS.map(([lock, run]) => `types ${lock} ${run} tsc --noEmit`),
    ...MANAGERS.flatMap(([lock, run]) => ['eslint.config.*', '.eslintrc.*']
      .map((config) => `lint ${lock},${config} ${run} eslint .`))]);
  assert.deepEqual(rows('nextjs'), [
    ...MANAGERS.map(([lock, run]) => `build ${lock} ${run} next build`),
    ...MANAGERS.map(([lock, run]) => `serve ${lock} ${run} next dev`)]);
  const vitest = (run) => `${run} vitest run --reporter=default --reporter=junit ` +
    '--outputFile.junit=node_modules/.cache/qory/junit.xml';
  assert.deepEqual(rows('vitest'), ['targeted', 'full'].flatMap((kind) =>
    MANAGERS.map(([lock, run]) => `${kind} ${lock} ${vitest(run)}`)));
  // The targeted rows run the unit tests only, so a Playwright spec matches no row.
  for (const row of readJson(path.join(MODULES, 'vitest/check-commands.json'))) {
    assert.deepEqual(row.tests, row.kind === 'targeted' ? ['**/*.test.ts', '**/*.test.tsx']
      : undefined);
  }
});

test('the settings of nextjs allow its skill and its agent, and nothing else', () => {
  const settings = readJson(path.join(MODULES, 'nextjs/settings/claude/settings.json'));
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
  const text = fs.readFileSync(path.join(MODULES, 'nextjs/agents/nextjs-reviewer.md'), 'utf8');
  const block = /^## Expected output\n[\s\S]*?^```json\n([\s\S]*?)\n```$/m.exec(text);
  assert.ok(block, 'nextjs-reviewer: no json block in ## Expected output');
  const example = JSON.parse(block[1]);
  assert.deepEqual(schema.errors(loaded, example, 'report.json'), []);
  assert.equal(example.reviewer, 'nextjs-reviewer');
});

// composed composes a copy of this repository with qory, the binary that QORY names, from a
// checkout that extends the software stack and lists the nine modules, and returns the checkout.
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
    ...TECHNOLOGY.map((name) => `    - source: {path: ${quoted}, module: ${name}}`),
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

test('a compose with the nine modules has 7 reviewers and 11 role notes', () => {
  const rows = readJson(path.join(home(), 'roles.json')).roles;
  const reviewers = rows.filter((row) => row.role === 'agents/reviewers');
  assert.deepEqual(reviewers.map((row) => row.agent), ['code-reviewer', 'test-reviewer',
    'acceptance-reviewer', 'security-reviewer', 'data-reviewer', 'failure-reviewer',
    'nextjs-reviewer']);
  assert.deepEqual(reviewers.at(-1).paths, ['**/app/**', '**/actions/**', '**/proxy.ts',
    '**/middleware.ts', '**/next.config.*', '**/env.ts']);
  const notes = readJson(path.join(home(), 'role-notes.json')).notes;
  const roles = (...names) => names.map((name) => `agents/${name}`);
  const all = roles('developer', 'debugger', 'check-writer', 'reviewers');
  const data = roles('developer', 'debugger', 'planner', 'reviewers');
  assert.deepEqual(Object.fromEntries(notes.map((note) => [note.name,
    `${note.module} ${note.layer} ${note.roles.join(',')}`])), {
    'drizzle-migrations': `drizzle 0 ${data}`,
    'nextjs-build-plan': `nextjs 0 ${roles('planner')}`,
    'nextjs-code': `nextjs 0 ${all}`,
    'nextjs-exploring': `nextjs 0 ${roles('explorer')}`,
    'playwright-tests': `playwright 0 ${all}`,
    'pnpm-packages': `pnpm 0 ${data}`,
    'postgresql-changes': `postgresql 0 ${data}`,
    'react-components': `react 0 ${all}`,
    'redis-client': `redis 0 ${roles('developer', 'debugger', 'reviewers')}`,
    'typescript-code': `typescript 0 ${all}`,
    'vitest-tests': `vitest 0 ${all}`,
  });
});

// call runs the checks script in this process, with the plugin folder of the compose, so that
// it reads the home of the compose, and returns the exit status and the lines of stdout.
let runs = 0;
function call(argv, { cwd = composed() } = {}) {
  const artifacts = path.join(tmp, `artifacts-${++runs}`);
  fs.mkdirSync(path.join(artifacts, '.reports'), { recursive: true });
  let out = '';
  let err = '';
  const first = watch();
  const env = { ...process.env, HOME: tmp, XDG_CONFIG_HOME: tmp, GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null' };
  delete env.QORY_HARNESS_HOME;
  const status = main(argv, { cwd, artifacts: [artifacts], env, firstLine: first.firstLine,
    plugin: path.join(home(), 'claude/plugin'),
    out: { write: (text) => { out += text; } }, err: { write: (text) => { err += text; } } });
  first.check(status, err);
  return { status, out, err, lines: out.split('\n').filter(Boolean) };
}

// picked returns the role notes that agent gets for file, and the count left out.
function picked(agent, file) {
  const list = path.join(tmp, `files-${++runs}.txt`);
  fs.writeFileSync(list, `${file}\n`);
  const result = call(['notes', agent, '--files', list]);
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
const JUNIT = 'node_modules/.cache/qory/junit.xml | junit';
const TESTS = '`**/*.test.ts`, `**/*.test.tsx`';

// expectedLines returns the lines of the verb for the package manager whose commands start
// with run, with a lint line when lint is true.
const expectedLines = (run, lint = true) => [
  `targeted | ${vitestLine(run)} | ${TESTS} | ${JUNIT} | module: vitest`,
  ...(lint ? [`lint | ${run} eslint . | none | none | none | module: typescript`] : []),
  `types | ${run} tsc --noEmit | none | none | none | module: typescript`,
  `build | ${run} next build | none | none | none | module: nextjs`,
  `full | ${vitestLine(run)} | none | ${JUNIT} | module: vitest`,
  `serve | ${run} next dev | none | none | none | module: nextjs`,
  'App address: http://localhost:3000',
];

test('the verb commands prints the rows of the package manager of the checkout', () => {
  assert.deepEqual(commandLines('pnpm-lock.yaml', 'eslint.config.mjs', 'a.test.ts'),
    expectedLines('pnpm exec'));
  assert.deepEqual(commandLines('package-lock.json', '.eslintrc.json'), expectedLines('npx'));
  assert.deepEqual(commandLines('yarn.lock', 'eslint.config.js'), expectedLines('yarn'));
  // With no ESLint configuration at the top, no module offers lint.
  assert.deepEqual(commandLines('yarn.lock', 'web/eslint.config.js'),
    expectedLines('yarn', false));
  // With two lockfiles, the first row of each kind whose when applies counts: pnpm, then npm.
  assert.deepEqual(commandLines('yarn.lock', 'package-lock.json', 'pnpm-lock.yaml',
    '.eslintrc.cjs'), expectedLines('pnpm exec'));
  assert.deepEqual(commandLines('yarn.lock', 'package-lock.json', '.eslintrc.cjs'),
    expectedLines('npx'));
  // With no lockfile, no module offers a command.
  assert.deepEqual(commandLines('package.json'), ['No module offers check commands.']);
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
