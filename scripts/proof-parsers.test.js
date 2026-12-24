// Tests of the proofs that need a parser (lib/proof-parsers.cjs, lib/parse-dump.cjs and the
// plugins in the folder parsers of software-factory): the kinds "a comment", "a text value in a
// code file" and "a look-only change" for TypeScript, JavaScript, SQL, HTML, CSS, SCSS, design
// tokens and Python, and "a comment" for the languages with a grammar. scripts/check.sh runs
// them. Each case makes a git checkout with a base commit and a head commit, and calls the proof
// as a function with the folder of the parsers: /opt/qory/parsers/node_modules, or the folder in
// PROOF_TEST_PARSERS, with the packages that qory's parsers folder pins, and the folder grammars
// beside it, as in qory's agent image. Without them, the tests are skipped, and so are the tests
// of Python without python3 3.9 or later on the PATH, or with one that a user other than root
// can change (scripts/root-only.js). PROOF_TEST_BASH replaces /bin/bash.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { rootOnly, firstOnPath } = require('./root-only.js');

const MODULES = path.join(__dirname, '../modules');
const { LIBRARY } = require(path.join(MODULES, 'core/skills/running-a-workflow/lib/registry.cjs'));
const SKILL = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
const { proof } = require(path.join(SKILL, 'workflow-checks.cjs'))(LIBRARY);
const PLUGINS = path.join(MODULES, 'software-factory/parsers');
const parsers = require(path.join(SKILL, 'lib/proof-parsers.cjs'))(LIBRARY);

const PARSERS = process.env.PROOF_TEST_PARSERS || '/opt/qory/parsers/node_modules';
const NO_PARSERS = ['typescript', 'libpg-query', 'parse5', 'postcss', 'postcss-scss']
  .every((name) => fs.existsSync(path.join(PARSERS, name, 'package.json'))) ? false
  : 'the parsers are not installed';
const GRAMMARS = path.join(path.dirname(PARSERS), 'grammars');
const NO_GRAMMARS = fs.existsSync(path.join(PARSERS, 'web-tree-sitter', 'package.json')) &&
  fs.existsSync(path.join(GRAMMARS, 'grammars.json')) ? false : 'the grammars are not installed';
if (process.env.PROOF_TEST_BASH) {
  require(path.join(PLUGINS, 'sh.cjs')).needs.program.command = process.env.PROOF_TEST_BASH;
}

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'proof-parsers-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const ENV = { PATH: process.env.PATH, HOME: tmp, LC_ALL: 'C' };
// CORE is the plugin folder of a harness home that qory composes, whose modules hold the parser
// plugins.
const CORE = require('./composed-home.js').compose(path.join(tmp, 'home'));
const LISTS = proof.trackLists({ extensions: () => ({}), plugin: CORE });

// versionOf returns the major.minor version that program prints with args, or null.
function versionOf(program, args) {
  const ran = childProcess.spawnSync(program, args, { encoding: 'utf8', env: ENV });
  return ran.status === 0 ? ran.stdout.trim() : null;
}
const PYTHON = versionOf('python3', ['-c', 'import sys; print("%d.%d" % sys.version_info[:2])']);
const PYTHON_MINOR = PYTHON && PYTHON.startsWith('3.') ? Number(PYTHON.split('.')[1]) : 0;
const NO_PYTHON = PYTHON_MINOR < 9 ? 'python3 3.9 or later is not on the PATH'
  : !rootOnly(firstOnPath('python3', ENV.PATH)) ? 'a user other than root can change python3'
    : false;

let count = 0;
function sh(dir, ...args) {
  return childProcess.execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c',
    'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false',
    ...args], { env: ENV, encoding: 'utf8' }).trim();
}

function commit(dir, files, message = 'change') {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    if (content === null) {
      fs.rmSync(file);
    } else {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content);
    }
  }
  sh(dir, 'add', '-A');
  sh(dir, 'commit', '-q', '--allow-empty', '-m', message);
  return sh(dir, 'rev-parse', 'HEAD');
}

const COMMENT = 'a comment';
const TEXT = 'a text value in a code file';
const LOOK = 'a look-only change';

// scene commits base, then head, and returns what prove needs.
function scene(base, head) {
  count += 1;
  const dir = path.join(tmp, `repo-${count}`);
  fs.mkdirSync(dir);
  sh(dir, 'init', '-q', '-b', 'main');
  const first = commit(dir, base, 'base');
  const inputs = path.join(tmp, `inputs-${count}`, 'inputs.json');
  fs.mkdirSync(path.dirname(inputs), { recursive: true });
  fs.writeFileSync(inputs, JSON.stringify({ qory: { harness_extensions: {},
    start_commits: [{ path: dir, commit: first }], start_artifacts: tmp } }));
  const rest = {};
  for (const name of Object.keys(base)) if (!Object.hasOwn(head, name)) rest[name] = null;
  commit(dir, { ...rest, ...head }, 'head');
  return { dir, inputs };
}

// run proves the change from base to head against kind, with the folder of the parsers.
function run(kind, base, head, parsers = { dir: PARSERS, grammars: GRAMMARS }) {
  const found = scene(base, head);
  const done = proof.prove({ cwd: found.dir, env: ENV, inputs: found.inputs, kind, lists: LISTS,
    parsers, plugin: path.join(MODULES, 'core') });
  for (const line of done.findings) assert.ok(line.split('\n')[0].length <= 100, line);
  return done.findings;
}

// cases defines a test for each [name, base, head, expected] of list: expected is 0 for a
// change that the proof passes and 1 for any other.
function cases(kind, list, skip = NO_PARSERS) {
  for (const [name, base, head, expected] of list) {
    test(`${kind}: ${name}`, { skip }, () => {
      const found = run(kind, base, head);
      assert.equal(found.length ? 1 : 0, expected, found.join('\n'));
    });
  }
}

const r = (text, from, to) => {
  assert.ok(text.includes(from), from);
  return text.replace(from, to);
};

// ---- comments: TypeScript, JavaScript, SQL and HTML -------------------------------------------

const TS = '// Greets a person.\nexport function greet(name: string): string {\n  const s = `Hello ${name} // not a comment`;\n  return s + "/* not a comment */";\n}\n\nexport function pick(a: number) {\n  return /* inline */ a;\n}\n';
const TSX = 'export function Hi(p: { name: string }) {\n  return <div>{/* a note */}Hi {p.name}</div>;\n}\n';
const JS = '/**\n * Adds two numbers.\n * @param {number} a first\n * @param {number} b second\n */\nexport function add(a, b) {\n  // plain comment\n  return a + b;\n}\n';
const SQL = "-- Active users.\nSELECT id, 'a -- b' AS label /* block */\nFROM users\nWHERE active = true;\n";
const FN = 'CREATE FUNCTION one() RETURNS int AS $$\nBEGIN\n  -- body note\n  RETURN 1;\nEND $$ LANGUAGE plpgsql;\n';
const HTML = '<!doctype html>\n<html>\n<!-- page head -->\n<head><title>T</title></head>\n<body>\n<p>Hi</p>\n<script>// script note\nvar x = 1;</script>\n</body>\n</html>\n';
const E = 'let x: number = "s";\n';
const H = '<!doctype html><html><body>\n%s\n</body></html>\n';
const h = (body) => H.replace('%s', body);

// These five files do not parse with the pinned parsers (the HTML-like comments of old scripts, a
// string continuation, UESCAPE and a psql variable), so the proof fails closed on them.
// An HTML text that parse5 reads as a comment but that does not start with <!-- (<! a >, </ a >,
// <?a?> and <![CDATA[ a ]]>) is code: the proof compares its source.
const COMMENT_CASES = [
  ['ts-comment', { 'a.ts': TS }, { 'a.ts': r(r(TS, 'Greets a person.', 'Says hello.'), 'inline', 'x') }, 0],
  ['ts-code', { 'a.ts': TS }, { 'a.ts': r(TS, 'return s +', 'return s.trim() +') }, 1],
  ['ts-jsdoc', { 'a.ts': TS }, { 'a.ts': r(TS, '// Greets a person.', '/**\n * Greets.\n * @param name who\n */') }, 0],
  ['ts-type', { 'a.ts': TS }, { 'a.ts': r(TS, 'a: number', 'a: bigint') }, 1],
  ['ts-template', { 'a.ts': TS }, { 'a.ts': r(TS, '// not a comment`', '// changed`') }, 1],
  ['ts-string', { 'a.ts': TS }, { 'a.ts': r(TS, '/* not a comment */', '/* changed */') }, 1],
  // A change of white space outside comments fails.
  ['ts-whitespace', { 'a.ts': TS }, { 'a.ts': r(r(TS, '  const s', '    const s'), '): string {', '):string{') }, 1],
  ['ts-directive', { 'a.ts': TS }, { 'a.ts': r(TS, '  return s', '  // @ts-ignore\n  return s') }, 1],
  ['ts-asi', { 'a.ts': TS }, { 'a.ts': r(TS, '/* inline */', '/* in\nline */') }, 1],
  ['tsx-comment', { 'a.tsx': TSX }, { 'a.tsx': r(TSX, 'a note', 'another note') }, 0],
  ['tsx-code', { 'a.tsx': TSX }, { 'a.tsx': r(TSX, 'Hi {p', 'Hello {p') }, 1],
  ['js-comment', { 'a.js': JS }, { 'a.js': r(JS, 'plain comment', 'other comment') }, 0],
  ['js-code', { 'a.js': JS }, { 'a.js': r(JS, 'a + b', 'a - b') }, 1],
  ['js-jsdoc-text', { 'a.js': JS }, { 'a.js': r(JS, 'Adds two numbers.', 'Sums.') }, 0],
  ['js-jsdoc-type', { 'a.js': JS }, { 'a.js': r(JS, '{number} a', '{string} a') }, 1],
  ['mjs-comment', { 'a.mjs': JS }, { 'a.mjs': r(JS, 'plain comment', 'other comment') }, 0],
  ['js-crlf', { 'a.js': JS }, { 'a.js': JS.replace(/\n/g, '\r\n') }, 1],
  ['js-parse-error', { 'a.js': JS }, { 'a.js': r(JS, 'return a + b;', 'return a + ;') }, 1],
  ['sql-comment', { 'a.sql': SQL }, { 'a.sql': r(r(SQL, 'Active users.', 'Users.'), 'block', 'x') }, 0],
  ['sql-code', { 'a.sql': SQL }, { 'a.sql': r(SQL, 'true', 'false') }, 1],
  ['sql-dash-string', { 'a.sql': SQL }, { 'a.sql': r(SQL, "'a -- b'", "'a -- c'") }, 1],
  ['sql-keyword-case', { 'a.sql': SQL }, { 'a.sql': r(SQL, 'FROM', 'from') }, 1],
  ['sql-hint', { 'a.sql': SQL }, { 'a.sql': r(SQL, '/* block */', '/*+ SeqScan(users) */') }, 1],
  ['sql-function-body', { 'a.sql': FN }, { 'a.sql': r(FN, '-- body note', '-- note') }, 1],
  ['sql-mysql', { 'a.sql': '-- a\nSELECT `id` FROM t;\n' }, { 'a.sql': '-- b\nSELECT `id` FROM t;\n' }, 1],
  ['html-comment', { 'a.html': HTML }, { 'a.html': r(HTML, 'page head', 'head') }, 0],
  ['html-code', { 'a.html': HTML }, { 'a.html': r(HTML, '<p>Hi', '<p>Hello') }, 1],
  ['html-script-comment', { 'a.html': HTML }, { 'a.html': r(HTML, 'script note', 'note') }, 1],
  ['html-conditional', { 'a.html': HTML }, { 'a.html': r(HTML, '<!-- page head -->', '<!--[if IE]><p>x</p><![endif]-->') }, 1],
  ['html-whitespace', { 'a.html': HTML }, { 'a.html': r(HTML, '<p>Hi</p>', '<p> Hi</p>') }, 1],
  ['file-added', { 'a.ts': TS }, { 'a.ts': TS, 'b.ts': TS }, 1],
  ['file-deleted', { 'a.ts': TS, 'b.ts': TS }, { 'a.ts': TS }, 1],
  ['file-renamed', { 'a.ts': TS }, { 'c.ts': TS }, 1],
  ['unsupported', { 'a.other': '# x\nputs 1\n' }, { 'a.other': '# y\nputs 1\n' }, 1],
  ['ts-nocheck-upper', { 'a.ts': `// note\n${E}` }, { 'a.ts': `// @TS-NOCHECK\n${E}` }, 1],
  ['js-tscheck-upper', { 'a.js': '// note\nlet x = 1;\n' }, { 'a.js': '// @TS-CHECK\nlet x = 1;\n' }, 1],
  ['ts-reference-upper', { 'a.ts': '// note\nlet x = 1;\n' }, { 'a.ts': '/// <REFERENCE path="b.ts" />\nlet x = 1;\n' }, 1],
  ['tsx-jsximportsource-lower', { 'a.tsx': '/** note */\nconst e = <div/>;\n' }, { 'a.tsx': '/** @jsximportsource preact */\nconst e = <div/>;\n' }, 1],
  ['ts-expect-error-spacing', { 'a.ts': `//note\n${E}` }, { 'a.ts': `//    @ts-expect-error\n${E}` }, 1],
  ['ts-expect-error-block', { 'a.ts': `/* note */\n${E}` }, { 'a.ts': `/* @ts-expect-error */\n${E}` }, 1],
  ['vitest-environment', { 'a.test.ts': `// @vitest-environment jsdom\n${E}` }, { 'a.test.ts': `// @vitest-environment node\n${E}` }, 1],
  ['jest-environment', { 'a.test.ts': `/** @jest-environment jsdom */\n${E}` }, { 'a.test.ts': `/** @jest-environment node */\n${E}` }, 1],
  ['ts-ignore-comment-text', { 'a.ts': `// @ts-ignore old\n${E}` }, { 'a.ts': `// @ts-ignore new reason\n${E}` }, 1],
  ['ts-triple-slash', { 'a.ts': '/// <reference path="b.ts" />\nlet x=1;\n' }, { 'a.ts': '/// <reference path="c.ts" />\nlet x=1;\n' }, 1],
  ['ts-join-tokens', { 'a.ts': 'let y = a/**/-/**/-b;\n' }, { 'a.ts': 'let y = a-/**/-b;\n' }, 0],
  ['ts-join-tokens2', { 'a.ts': 'let y = a-/**/-b;\n' }, { 'a.ts': 'let y = a--b;\n' }, 1],
  ['js-regex-slashes', { 'a.js': 'const r = /a\\/\\/b/; // c1\n' }, { 'a.js': 'const r = /a\\/\\/b/; // c2\n' }, 0],
  ['js-regex-vs-comment', { 'a.js': 'const r = /a/ // b/;\n' }, { 'a.js': 'const r = /a/ // c/;\n' }, 0],
  ['js-asi-block-newline', { 'a.js': 'function f(){ return /* a */ 1 }\n' }, { 'a.js': 'function f(){ return /* a\n */ 1 }\n' }, 1],
  ['tsx-jsx-comment', { 'a.tsx': 'const e = <div>{/* a */}x</div>;\n' }, { 'a.tsx': 'const e = <div>{/* b */}x</div>;\n' }, 0],
  ['tsx-jsx-comment-removed', { 'a.tsx': 'const e = <div>{/* a */}x</div>;\n' }, { 'a.tsx': 'const e = <div>x</div>;\n' }, 0],
  ['jsx-jsx-comment', { 'a.jsx': 'const e = <div>{/* a */}x</div>;\n' }, { 'a.jsx': 'const e = <div>{/* b */}x</div>;\n' }, 0],
  ['jsx-text-slashes', { 'a.jsx': 'const e = <div>// a</div>;\n' }, { 'a.jsx': 'const e = <div>// b</div>;\n' }, 1],
  ['jsx-in-js', { 'a.js': 'const e = <div>{/* a */}x</div>;\n' }, { 'a.js': 'const e = <div>{/* b */}x</div>;\n' }, 0],
  ['ts-generic-vs-jsx-ext', { 'a.ts': 'const f = <T,>(x: T) => x; // a\n' }, { 'a.ts': 'const f = <T,>(x: T) => x; // b\n' }, 0],
  ['js-jsdoc-type-cast', { 'a.js': 'const x = /** @type {number} */ (y);\n' }, { 'a.js': 'const x = /** @type {string} */ (y);\n' }, 1],
  ['js-jsdoc-readonly', { 'a.js': 'class A { /** note */ x = 1; }\n' }, { 'a.js': 'class A { /** @readonly */ x = 1; }\n' }, 1],
  ['js-jsdoc-private', { 'a.js': 'class A { /** note */ x = 1; }\n' }, { 'a.js': 'class A { /** @private */ x = 1; }\n' }, 1],
  ['js-jsdoc-type-inline-trailing', { 'a.js': 'let a = 1, /** @type {number} */ b = 2;\n' }, { 'a.js': 'let a = 1, /** @type {string} */ b = 2;\n' }, 1],
  ['ts-sourcemap', { 'a.js': 'x();\n//# sourceMappingURL=a.map\n' }, { 'a.js': 'x();\n//# sourceMappingURL=b.map\n' }, 1],
  ['js-pure-trailing', { 'a.js': 'const a = /* x */ f();\n' }, { 'a.js': 'const a = /* #__PURE__ */ f();\n' }, 1],
  ['js-comment-in-template-expr', { 'a.js': 'const s = `${/* a */ x}`;\n' }, { 'a.js': 'const s = `${/* b */ x}`;\n' }, 0],
  ['js-html-comment-legacy', { 'a.js': 'x = 1;\n<!-- a\n' }, { 'a.js': 'x = 1;\n<!-- b\n' }, 1],
  ['js-html-close-comment', { 'a.js': 'x = 1;\n--> y = 2\n' }, { 'a.js': 'x = 1;\n--> y = 3\n' }, 1],
  ['js-two-files-one-code', { 'a.js': '// a\nx=1;\n', 'b.ts': 'let y = 1;\n' }, { 'a.js': '// b\nx=1;\n', 'b.ts': 'let y = 2;\n' }, 1],
  ['js-eslint-inline-trailing', { 'a.js': 'x = 1; // note\n' }, { 'a.js': 'x = 1; // eslint-disable-line\n' }, 1],
  ['js-eslint-block-midline', { 'a.js': 'x = 1; /* note */\n' }, { 'a.js': 'x = 1; /* eslint-disable-line no-undef */\n' }, 1],
  ['js-eslint-after-text', { 'a.js': '// note\nx=1;\n' }, { 'a.js': '//  eslint-disable no-undef\nx=1;\n' }, 1],
  ['js-eslint-jsdoc', { 'a.js': '/* note */\nx=1;\n' }, { 'a.js': '/** eslint-disable */\nx=1;\n' }, 1],
  ['ts-unicode-escape-ident', { 'a.ts': 'let \\u0061 = 1; // a\n' }, { 'a.ts': 'let a = 1; // a\n' }, 1],
  ['js-jsdoc-import', { 'a.js': '/** @import { A } from "./a" */\nlet x = 1;\n' }, { 'a.js': '/** @import { A } from "./b" */\nlet x = 1;\n' }, 1],
  ['js-jsdoc-extends', { 'a.js': '/** @extends {Base<string>} */\nclass A extends Base {}\n' }, { 'a.js': '/** @extends {Base<number>} */\nclass A extends Base {}\n' }, 1],
  ['js-jsdoc-implements', { 'a.js': '/** @implements {I1} */\nclass A {}\n' }, { 'a.js': '/** @implements {I2} */\nclass A {}\n' }, 1],
  ['js-jsdoc-typedef-property', { 'a.js': '/**\n * @typedef {Object} P\n * @property {number} x\n */\nlet y = 1;\n' }, { 'a.js': '/**\n * @typedef {Object} P\n * @property {string} x\n */\nlet y = 1;\n' }, 1],
  ['js-jsdoc-template-add', { 'a.js': '/**\n * @template T\n * @param {T} a\n */\nfunction f(a) {}\n' }, { 'a.js': '/**\n * @template {string} T\n * @param {T} a\n */\nfunction f(a) {}\n' }, 1],
  ['js-jsdoc-description-only', { 'a.js': '/**\n * Old text.\n * @param {number} a first\n */\nfunction f(a) {}\n' }, { 'a.js': '/**\n * New text.\n * @param {number} a the first\n */\nfunction f(a) {}\n' }, 0],
  ['js-tscheck-mixed-case-in-jsx', { 'a.jsx': '// note\nconst e = <div/>;\n' }, { 'a.jsx': '// @TS-NoCheck\nconst e = <div/>;\n' }, 1],
  ['sql-minus-comment-minus', { 'a.sql': 'SELECT 5 -/* a */- 2;\n' }, { 'a.sql': 'SELECT 5 -/* b */- 2;\n' }, 0],
  ['sql-minus-comment-minus-removed', { 'a.sql': 'SELECT 5 -/* a */- 2;\n' }, { 'a.sql': 'SELECT 5 -- 2;\n' }, 1],
  ['sql-op-with-comment', { 'a.sql': 'SELECT 5 +/* a */- 2;\n' }, { 'a.sql': 'SELECT 5 +/* b */- 2;\n' }, 0],
  ['sql-op-comment-join', { 'a.sql': 'SELECT 1 </* a */> 2;\n' }, { 'a.sql': 'SELECT 1 <> 2;\n' }, 1],
  ['sql-nested-comment', { 'a.sql': 'SELECT 1 /* a /* b */ c */;\n' }, { 'a.sql': 'SELECT 1 /* a /* d */ c */;\n' }, 0],
  ['sql-string-continuation', { 'a.sql': "SELECT 'a'\n-- x\n'b';\n" }, { 'a.sql': "SELECT 'a'\n-- y\n'b';\n" }, 1],
  ['sql-string-continuation-sameline', { 'a.sql': "SELECT 'a' -- x\n'b';\n" }, { 'a.sql': "SELECT 'a' /* x */ 'b';\n" }, 1],
  ['sql-uescape', { 'a.sql': "SELECT U&'d!0061t' /* a */ UESCAPE '!';\n" }, { 'a.sql': "SELECT U&'d!0061t' /* b */ UESCAPE '!';\n" }, 1],
  ['sql-hint-added', { 'a.sql': 'SELECT /* a */ 1;\n' }, { 'a.sql': 'SELECT /*+ SeqScan(t) */ 1;\n' }, 1],
  ['sql-psql-var', { 'a.sql': "SELECT :'v' -- a\n;\n" }, { 'a.sql': "SELECT :'v' -- b\n;\n" }, 1],
  ['sql-goose', { 'a.sql': '-- note\nSELECT 1;\n' }, { 'a.sql': '-- +goose Up\nSELECT 1;\n' }, 1],
  ['sql-goose-statementbegin', { 'a.sql': '-- +goose StatementBegin\nSELECT 1;\n' }, { 'a.sql': '-- +goose StatementEnd\nSELECT 1;\n' }, 1],
  ['sql-flyway-upper', { 'a.sql': '-- note\nSELECT 1;\n' }, { 'a.sql': '-- +GOOSE Up\nSELECT 1;\n' }, 1],
  ['sql-sqlc-name', { 'a.sql': '-- name: A :one\nSELECT 1;\n' }, { 'a.sql': '-- name: B :one\nSELECT 1;\n' }, 1],
  ['sql-sqlc-name-nospace', { 'a.sql': '-- note\nSELECT 1;\n' }, { 'a.sql': '--name: B :one\nSELECT 1;\n' }, 1],
  ['sql-dollar-body-code', { 'a.sql': 'CREATE FUNCTION f() RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql;\n' }, { 'a.sql': 'CREATE FUNCTION f() RETURNS int AS $$ SELECT 2 $$ LANGUAGE sql;\n' }, 1],
  ['sql-case-keyword', { 'a.sql': 'select 1; -- a\n' }, { 'a.sql': 'SELECT 1; -- a\n' }, 1],
  ['sql-comment-in-ident', { 'a.sql': 'SELECT "a--b" FROM t; -- x\n' }, { 'a.sql': 'SELECT "a--b" FROM t; -- y\n' }, 0],
  ['sql-two-stmts-comment-between', { 'a.sql': 'SELECT 1; /* a */ SELECT 2;\n' }, { 'a.sql': 'SELECT 1; /* b */ SELECT 2;\n' }, 0],
  ['html-empty-comment-abrupt', { 'a.html': h('<!-->visible A-->') }, { 'a.html': h('<!-->visible B-->') }, 1],
  ['html-empty-comment-abrupt2', { 'a.html': h('<!--->visible A-->') }, { 'a.html': h('<!--->visible B-->') }, 1],
  ['html-bang-close', { 'a.html': h('<!-- a --!><p>A</p>-->') }, { 'a.html': h('<!-- a --!><p>B</p>-->') }, 1],
  ['html-textarea', { 'a.html': h('<textarea><!-- a --></textarea>') }, { 'a.html': h('<textarea><!-- b --></textarea>') }, 1],
  ['html-title', { 'a.html': '<title><!-- a --></title>' }, { 'a.html': '<title><!-- b --></title>' }, 1],
  ['html-noscript', { 'a.html': h('<noscript><!-- a --></noscript>') }, { 'a.html': h('<noscript><!-- b --></noscript>') }, 0],
  ['html-xmp', { 'a.html': h('<xmp><!-- a --></xmp>') }, { 'a.html': h('<xmp><!-- b --></xmp>') }, 1],
  ['html-iframe', { 'a.html': h('<iframe><!-- a --></iframe>') }, { 'a.html': h('<iframe><!-- b --></iframe>') }, 1],
  ['html-noembed', { 'a.html': h('<noembed><!-- a --></noembed>') }, { 'a.html': h('<noembed><!-- b --></noembed>') }, 1],
  ['html-plaintext', { 'a.html': h('<plaintext><!-- a -->') }, { 'a.html': h('<plaintext><!-- b -->') }, 1],
  ['html-ie-cond', { 'a.html': h('<!--[if IE]><p>a</p><![endif]-->') }, { 'a.html': h('<!--[if IE]><p>b</p><![endif]-->') }, 1],
  ['html-ie-cond-revealed', { 'a.html': h('<!--[if !IE]><!--><p>a</p><!--<![endif]-->') }, { 'a.html': h('<!--[if !IE]><!--><p>b</p><!--<![endif]-->') }, 1],
  ['html-ie-cond-revealed-comment', { 'a.html': h('<!--[if !IE]><!--><!-- a --><!--<![endif]-->') }, { 'a.html': h('<!--[if !IE]><!--><!-- b --><!--<![endif]-->') }, 0],
  ['html-ie-cond-upper', { 'a.html': h('<!--[IF IE]><p>a</p><![ENDIF]-->') }, { 'a.html': h('<!--[IF IE]><p>b</p><![ENDIF]-->') }, 1],
  ['html-plain-comment', { 'a.html': h('<!-- a -->') }, { 'a.html': h('<!-- b -->') }, 0],
  ['html-comment-dashes', { 'a.html': h('<!-- a -- b -->') }, { 'a.html': h('<!-- a -- c -->') }, 0],
  ['html-bogus-comment', { 'a.html': h('<! a >') }, { 'a.html': h('<! b >') }, 1],
  ['html-bogus-endtag', { 'a.html': h('</ a >') }, { 'a.html': h('</ b >') }, 1],
  ['html-qmark-bogus', { 'a.html': h('<?a?>') }, { 'a.html': h('<?b?>') }, 1],
  ['html-cdata', { 'a.html': h('<![CDATA[a]]>') }, { 'a.html': h('<![CDATA[b]]>') }, 1],
  ['html-comment-in-attr', { 'a.html': h('<p title="<!-- a -->">x</p>') }, { 'a.html': h('<p title="<!-- b -->">x</p>') }, 1],
  ['html-svg-cdata', { 'a.html': h('<svg><![CDATA[a]]></svg>') }, { 'a.html': h('<svg><![CDATA[b]]></svg>') }, 1],
  ['html-comment-joins-text', { 'a.html': h('a<!-- x -->b') }, { 'a.html': h('ab') }, 0],
  ['html-unclosed-comment', { 'a.html': h('<p>x</p><!-- a <p>y</p>') }, { 'a.html': h('<p>x</p><!-- a <p>z</p>') }, 0],
  ['html-script-type-text', { 'a.html': h('<script type="text/template"><!-- a --></script>') }, { 'a.html': h('<script type="text/template"><!-- b --></script>') }, 1],
  ['html-comment-in-pre-start', { 'a.html': h('<pre>\n<!-- a -->x</pre>') }, { 'a.html': h('<pre><!-- a -->\nx</pre>') }, 1],
  ['html-pre-remove-comment', { 'a.html': h('<pre><!-- a -->\nx</pre>') }, { 'a.html': h('<pre>\nx</pre>') }, 1],
  ['html-listing-remove-comment', { 'a.html': h('<listing><!-- a -->\nx</listing>') }, { 'a.html': h('<listing>\nx</listing>') }, 1],
  ['html-pre-add-comment', { 'a.html': h('<pre>\nx</pre>') }, { 'a.html': h('<pre><!---->\nx</pre>') }, 1],
];

// A comment that a server, a template engine or a scanner reads is code.
const HTML_CODE_COMMENTS = ['<?php system($_GET["c"]); ?>', '<![CDATA[ x ]]>', 'esi <esi:include src="/x"/>',
  '{{ 7 * 7 }}', '{% include "/etc/passwd" %}', '<%= 1 %>', '#include virtual="/x"', '${x}'];
for (const body of HTML_CODE_COMMENTS) {
  COMMENT_CASES.push([`html-code-comment ${body.slice(0, 12)}`, { 'a.html': h('<!-- a -->') },
    { 'a.html': h(`<!-- ${body} -->`) }, 1]);
}
for (const word of ['nosemgrep', 'lgtm[js/x]', 'gitleaks:allow', 'pragma: allowlist secret', 'NOSONAR',
  'nosec', 'noqa', 'codeql[js/x]', 'snyk:ignore']) {
  COMMENT_CASES.push([`ts-suppression ${word}`, { 'a.ts': 'f(); // note\n' },
    { 'a.ts': `f(); // ${word}\n` }, 1]);
}
COMMENT_CASES.push(['sql-suppression', { 'a.sql': '-- note\nSELECT 1;\n' }, { 'a.sql': '-- nosemgrep\nSELECT 1;\n' }, 1]);
COMMENT_CASES.push(['html-suppression', { 'a.html': h('<!-- a -->') }, { 'a.html': h('<!-- nosemgrep -->') }, 1]);

// A change of white space outside the comments, with a change of a comment, fails; a comment added,
// removed or moved with its line passes.
COMMENT_CASES.push(
  ['ts: a comment and spaces around code', { 'a.ts': '// a\nconst x=1+2;\n' }, { 'a.ts': '// b\nconst x = 1 + 2;\n' }, 1],
  ['ts: a comment and a new indentation', { 'a.ts': 'if (a) {\n  b(); // a\n}\n' }, { 'a.ts': 'if (a) {\n    b(); // b\n}\n' }, 1],
  ['ts: a comment line removed passes', { 'a.ts': '// a\nf();\n' }, { 'a.ts': 'f();\n' }, 0],
  ['ts: a comment line removed in a block passes', { 'a.ts': 'if (a) {\n  // a\n  b();\n}\n' }, { 'a.ts': 'if (a) {\n  b();\n}\n' }, 0],
  ['ts: a trailing comment added passes', { 'a.ts': 'f();\n' }, { 'a.ts': 'f(); // a\n' }, 0],
  ['ts: a block comment before code passes', { 'a.ts': '  f();\n' }, { 'a.ts': '  /* a */ f();\n' }, 0],
  ['ts: a blank line added with a comment fails', { 'a.ts': '// a\nf();\n' }, { 'a.ts': '// b\n\nf();\n' }, 1],
  ['sql: a comment and spaces', { 'a.sql': '-- a\nselect 1+2;\n' }, { 'a.sql': '-- b\nselect 1 + 2;\n' }, 1],
  ['sql: a comment line removed passes', { 'a.sql': '-- a\nselect 1;\n' }, { 'a.sql': 'select 1;\n' }, 0],
  ['html: a comment and spaces', { 'a.html': h('<!-- a --><p>a</p>') }, { 'a.html': h('<!-- b --><p>a </p>') }, 1],
);
COMMENT_CASES.push(
  ['html: a php tag added', { 'a.html': h('<p>a</p>') }, { 'a.html': h('<p>a</p><?php system($_GET["c"]); ?>') }, 1],
  ['html: a php tag changed', { 'a.html': h('<?php a(); ?>') }, { 'a.html': h('<?php b(); ?>') }, 1],
  ['html: a cdata section added', { 'a.html': h('<p>a</p>') }, { 'a.html': h('<p>a</p><![CDATA[ x ]]>') }, 1],
  ['html: a real comment next to a bogus one', { 'a.html': h('<!-- a --><?x?>') }, { 'a.html': h('<!-- b --><?x?>') }, 0],
);
// Any comment with a word of suppression is code, whatever the language.
for (const word of ['skip the header row', 'ignore this', 'disable it', 'suppress', 'nolint', 'noinspection',
  'nocheck', 'formatter: off', 'allowlist nextline secret', 'Ignored']) {
  COMMENT_CASES.push([`ts-word ${word}`, { 'a.ts': 'f(); // note\n' }, { 'a.ts': `f(); // ${word}\n` }, 1]);
  COMMENT_CASES.push([`html-word ${word}`, { 'a.html': h('<!-- a -->') }, { 'a.html': h(`<!-- ${word} -->`) }, 1]);
}
// A blob that is not valid UTF-8 has no proof of a comment, a text value or a look value.
test('a blob that is no UTF-8 says to propose the standard track', { skip: NO_PARSERS }, () => {
  const bad = Buffer.concat([Buffer.from('f(); // a '), Buffer.from([0xff, 0xfe]), Buffer.from('\n')]);
  const good = 'f(); // a\n';
  for (const kind of [COMMENT, TEXT, LOOK]) {
    for (const [base, head] of [[good, bad], [bad, good]]) {
      const found = run(kind, { 'a.ts': base }, { 'a.ts': head });
      assert.equal(found.length, 1, kind);
      assert.match(found[0], /^Propose the standard track: "a\.ts" is not valid UTF-8\./);
    }
  }
});

cases(COMMENT, COMMENT_CASES);
// A TypeScript file and a Python file, both with comments only.
test('a comment: two languages, comments only', { skip: NO_PARSERS || NO_PYTHON }, () => {
  const py = '# a comment\nx = 1\n';
  assert.deepEqual(run(COMMENT, { 'a.ts': TS, 'a.py': py },
    { 'a.ts': r(TS, 'Greets a person.', 'Hi.'), 'a.py': r(py, 'a comment', 'b') }), []);
});

// ---- text values -----------------------------------------------------------------------------

const LABEL = "export const saveLabel = 'Save';\nexport const cancelLabel = 'Cancel';\n";
const SHOWN = "console.log('Save');\nconsole.log('Cancel');\n";
const BUTTON = 'export function Save() {\n  return <button title="Save" className="btn">Save</button>;\n}\n';

// A SQL file has no text value proof: each SQL case below fails with the finding to propose the
// standard track.
const TEXT_CASES = [
  ['a changed label in a constant fails: it is no display position', { 'a.ts': LABEL }, { 'a.ts': r(LABEL, "'Save'", "'Save it'") }, 1],
  ['a changed label in JSX text and in a title passes', { 'a.tsx': BUTTON }, { 'a.tsx': r(r(BUTTON, '>Save<', '>Save it<'), 'title="Save"', 'title="Save it"') }, 0],
  ['a changed string next to a changed identifier fails', { 'a.ts': LABEL }, { 'a.ts': r(LABEL, "saveLabel = 'Save'", "saveTitle = 'Save it'") }, 1],
  ['a changed identifier fails', { 'a.ts': LABEL }, { 'a.ts': r(LABEL, 'saveLabel', 'saveTitle') }, 1],
  ['a string and a comment together fail', { 'a.ts': LABEL }, { 'a.ts': `// note\n${r(LABEL, "'Save'", "'Save it'")}` }, 1],
  ['a changed import fails', { 'a.ts': "import a from './a';\nexport const x = a;\n" }, { 'a.ts': "import a from './b';\nexport const x = a;\n" }, 1],
  ['a changed key of an object fails', { 'a.ts': "export const o = { 'a': 'one' };\n" }, { 'a.ts': "export const o = { 'b': 'one' };\n" }, 1],
  ['a changed value of an object fails: it is no display position', { 'a.ts': "export const o = { 'a': 'one' };\n" }, { 'a.ts': "export const o = { 'a': 'two' };\n" }, 1],
  ['a changed comparison fails', { 'a.ts': "export const f = (x: string) => x === 'admin';\n" }, { 'a.ts': "export const f = (x: string) => x === 'user';\n" }, 1],
  ['a changed use client directive fails', { 'a.tsx': "'use client';\nexport const x = 1;\n" }, { 'a.tsx': "'use server';\nexport const x = 1;\n" }, 1],
  ['a changed property access by string fails', { 'a.ts': "export const v = o['a'];\n" }, { 'a.ts': "export const v = o['b'];\n" }, 1],
  ['a changed test id attribute fails', { 'a.tsx': 'export const a = <i data-testid="x">y</i>;\n' }, { 'a.tsx': 'export const a = <i data-testid="z">y</i>;\n' }, 1],
  ['a changed class name attribute fails', { 'a.tsx': 'export const a = <i className="x">y</i>;\n' }, { 'a.tsx': 'export const a = <i className="z">y</i>;\n' }, 1],
  ['a changed tagged template fails', { 'a.ts': 'export const q = sql`select 1`;\n' }, { 'a.ts': 'export const q = sql`select 2`;\n' }, 1],
  ['a changed template text with a substitution fails', { 'a.ts': 'export const m = (n: string) => `Hello ${n}`;\n' }, { 'a.ts': 'export const m = (n: string) => `Hi ${n}`;\n' }, 1],
  ['a changed substitution fails', { 'a.ts': 'export const m = (n: string, k: string) => `Hello ${n}`;\n' }, { 'a.ts': 'export const m = (n: string, k: string) => `Hello ${k}`;\n' }, 1],
  ['a changed number fails', { 'a.ts': 'export const n = 1;\n' }, { 'a.ts': 'export const n = 2;\n' }, 1],
  ['sql: a changed string constant has no proof', { 'a.sql': "SELECT 'a' AS label FROM t;\n" }, { 'a.sql': "SELECT 'b' AS label FROM t;\n" }, 1],
  ['sql: a changed identifier fails', { 'a.sql': "SELECT 'a' AS label FROM t;\n" }, { 'a.sql': "SELECT 'a' AS name FROM t;\n" }, 1],
  ['sql: a changed number fails', { 'a.sql': 'SELECT 1 FROM t;\n' }, { 'a.sql': 'SELECT 2 FROM t;\n' }, 1],
  ['sql: a changed function body fails', { 'a.sql': 'CREATE FUNCTION f() RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql;\n' }, { 'a.sql': 'CREATE FUNCTION f() RETURNS int AS $$ SELECT 2 $$ LANGUAGE sql;\n' }, 1],
  ['sql: a changed comment fails', { 'a.sql': "-- a\nSELECT 'a';\n" }, { 'a.sql': "-- b\nSELECT 'a';\n" }, 1],
  ['html: a changed text passes', { 'a.html': h('<p>Hi</p>') }, { 'a.html': h('<p>Hello</p>') }, 0],
  ['html: a changed title attribute passes', { 'a.html': h('<p title="a">Hi</p>') }, { 'a.html': h('<p title="b">Hi</p>') }, 0],
  ['html: a changed href fails', { 'a.html': h('<a href="/a">Hi</a>') }, { 'a.html': h('<a href="/b">Hi</a>') }, 1],
  ['html: a changed script fails', { 'a.html': h('<script>var a = 1;</script>') }, { 'a.html': h('<script>var a = 2;</script>') }, 1],
  ['html: a changed tag fails', { 'a.html': h('<p>Hi</p>') }, { 'a.html': h('<div>Hi</div>') }, 1],
  ['html: a changed comment fails', { 'a.html': h('<!-- a --><p>Hi</p>') }, { 'a.html': h('<!-- b --><p>Hi</p>') }, 1],
];
TEXT_CASES.push(
  ['a string and spaces around code', { 'a.ts': "export const a = 'x';\n" }, { 'a.ts': "export  const a = 'y';\n" }, 1],
  ['a string and a new line', { 'a.ts': "export const a = 'x';\n" }, { 'a.ts': "export const a =\n  'y';\n" }, 1],
  ['html: a text and spaces in a tag', { 'a.html': h('<p class="a">x</p>') }, { 'a.html': h('<p  class="a">y</p>') }, 1],
);
// The deny list of the kind (lib/text-deny.cjs), and the places that are no text.
const tsCase = (before, after, expected = 1) => [`ts: ${after.trim().slice(0, 60)}`,
  { 'a.ts': `${before}\n` }, { 'a.ts': `${after}\n` }, expected];
TEXT_CASES.push(
  // a comparison, in each form
  tsCase('export const f = (role: string) => role === "admin";', 'export const f = (role: string) => role === "guest";'),
  tsCase('export const f = (role: string) => role == "admin";', 'export const f = (role: string) => role == "guest";'),
  tsCase('export const f = (role: string) => role !== "admin";', 'export const f = (role: string) => role !== "guest";'),
  tsCase('export const f = (role: string) => "admin" === role;', 'export const f = (role: string) => "guest" === role;'),
  tsCase('export const f = (k: string, o: object) => "a" in o;', 'export const f = (k: string, o: object) => "b" in o;'),
  // a case label
  tsCase('export function f(x: string) { switch (x) { case "a": return 1; default: return 2; } }', 'export function f(x: string) { switch (x) { case "b": return 1; default: return 2; } }'),
  // the text that a case returns is no display position
  tsCase('export function f(x: string) { switch (x) { case "a": return "One"; default: return "Two"; } }', 'export function f(x: string) { switch (x) { case "a": return "First"; default: return "Two"; } }'),
  // a type
  tsCase('export let x: "a" | "b" = "a";', 'export let x: "a" | "c" = "a";'),
  tsCase('export type K = "a" | "b";', 'export type K = "a" | "c";'),
  // membership: includes, indexOf and has, with the strings as the list and as the argument
  tsCase('export const f = (x: string) => ["a", "b"].includes(x);', 'export const f = (x: string) => ["a", "c"].includes(x);'),
  tsCase('export const f = (x: string) => ["a", "b"].indexOf(x) >= 0;', 'export const f = (x: string) => ["a", "c"].indexOf(x) >= 0;'),
  tsCase('export const f = (x: string) => new Set(["a", "b"]).has(x);', 'export const f = (x: string) => new Set(["a", "c"]).has(x);'),
  tsCase('export const f = (x: string) => x.includes("a");', 'export const f = (x: string) => x.includes("b");'),
  tsCase('export const f = (x: string) => x.startsWith("a");', 'export const f = (x: string) => x.startsWith("b");'),
  tsCase('export const f = (x: string) => x.endsWith("a");', 'export const f = (x: string) => x.endsWith("b");'),
  tsCase('export const f = (x: string) => x.match("a");', 'export const f = (x: string) => x.match("b");'),
  tsCase('export const f = (m: Map<string, number>) => m.has("a");', 'export const f = (m: Map<string, number>) => m.has("b");'),
  // eval-like calls and commands
  tsCase('eval("a()");', 'eval("b()");'),
  tsCase('export const f = new Function("return 1");', 'export const f = new Function("return 2");'),
  tsCase('setTimeout("a()", 1);', 'setTimeout("b()", 1);'),
  tsCase('setInterval("a()", 1);', 'setInterval("b()", 1);'),
  tsCase('execSync("ls");', 'execSync("pwd");'),
  tsCase('exec("ls");', 'exec("pwd");'),
  tsCase('spawn("ls", ["-la"]);', 'spawn("ls", ["-lh"]);'),
  tsCase('db.query("x");', 'db.query("y");'),
  tsCase('db.execute("x");', 'db.execute("y");'),
  tsCase('fetch("a");', 'fetch("b");'),
  tsCase('const a = require("a");', 'const a = require("b");'),
  tsCase('const a = import("a");', 'const a = import("b");'),
  // a selector and a test id
  tsCase('document.querySelector("#a");', 'document.querySelector("#b");'),
  tsCase('screen.getByText("Save");', 'screen.getByText("Saved");'),
  tsCase('page.locator("text=Save");', 'page.locator("text=Saved");'),
  ['ts: a test id', { 'a.tsx': 'export const A = <i data-testid="a">x</i>;\n' }, { 'a.tsx': 'export const A = <i data-testid="b">x</i>;\n' }, 1],
  // the content of a string
  tsCase('console.log("See https://a.example/x");', 'console.log("See https://b.example/x");'),
  tsCase('console.log("See the page");', 'console.log("See https://b.example/x");'),
  tsCase('console.log("<b>Save</b>");', 'console.log("<b>Saved</b>");'),
  tsCase('console.log("Hello");', 'console.log("Hello {{ name }}");'),
  tsCase('console.log("Hello");', 'console.log("<%= name %>");'),
  tsCase('console.log("Hello");', 'console.log("Hello ${name}");'),
  tsCase('console.log("select * from t");', 'console.log("select * from u");'),
  tsCase('console.log("Hello");', 'console.log("delete from users where id = 1");'),
  tsCase('console.log("ls");', 'console.log("rm -rf /tmp/x");'),
  tsCase('console.log("Hello");', 'console.log("echo a && echo b");'),
  tsCase('console.log("/etc/hosts");', 'console.log("/etc/passwd");'),
  tsCase('console.log("Hello");', 'console.log("../../etc/passwd");'),
  // text for a person passes
  tsCase('export const label = "Save";', 'export const label = "Save it";'),
  tsCase('console.log("Saved");', 'console.log("Saved.");', 0),
  tsCase('throw new Error("Failed");', 'throw new Error("Failed to save");', 0),
  tsCase('alert("Saved");', 'alert("Saved the file");'),
  tsCase('console.log("Yes/No");', 'console.log("Yes/No/Maybe");'),
  tsCase('console.log("Yes/No");', 'console.log("Yes or No");', 0),
  ['ts: a JSX label and a title', { 'a.tsx': 'export const A = <b title="Save">Save</b>;\n' }, { 'a.tsx': 'export const A = <b title="Save it">Save it</b>;\n' }, 0],
);

// The characters that join or redirect commands, a scheme with a tab, a host name or an address,
// and the call shape are code; a plain sentence with a full stop, a comma or a parenthesis is text.
for (const text of ['a; b', 'a | b', 'a & b', 'a > b', 'a < b', 'a`b', '$(x)', 'java\tscript:x',
  'vbscript:x', '__import__', 'bash -c x', 'evil.com', 'http://x', '10.0.0.1', '../x', 'f(x)',
  'a/../b', 'x.y.example']) {
  TEXT_CASES.push(tsCase('console.log("Hello");', `console.log("${text}");`));
}
for (const text of ['Saved. Next', 'Hello, world.', 'Save (optional)', 'Item added.', 'Yes or no?',
  "It's done", 'Total: 5 items']) {
  TEXT_CASES.push(tsCase('console.log("Hello");', `console.log("${text}");`, 0));
}

// Other forms of a link and a command: a wide character, a scheme with a colon and no space, an
// interpolation, a shebang, and a line break in a command line. A colon and a space is text.
for (const text of ['\uff48\uff54\uff54\uff50\uff1a\uff0f\uff0fx', 'id:5', 'ab:c', 'file:x', '#{x}', '#!/bin/sh',
  'ls -la\\nfoo', 'foo\\nls -la', 'java\\nscript:x']) {
  TEXT_CASES.push(tsCase('console.log("Hello");', `console.log("${text}");`));
}
// The ignorable code points and the ideographic full stops are no way past a host name.
for (const text of ['evil\u200b.com', 'evil\u00ad.com', 'evil\u2060.com', 'evil\ufeff.com',
  'evil\u3002com', 'evil\uff61com', 'evil\u200d.com']) {
  TEXT_CASES.push(tsCase('console.log("Hello");', `console.log("${text}");`));
}
for (const text of ['Total: 5 items', 'Note: saved', 'Note: the file is saved', 'Time 10:30']) {
  TEXT_CASES.push(tsCase('console.log("Hello");', `console.log("${text}");`, 0));
}

// SQL files have no text value proof.
test('a text value in a SQL file has no proof', { skip: NO_PARSERS }, () => {
  const found = run(TEXT, { 'a.sql': "SELECT 'a';\n" }, { 'a.sql': "SELECT 'b';\n" });
  assert.equal(found.length, 1);
  assert.match(found[0], /^Propose the standard track: "a\.sql" has no text value proof yet\./);
});

cases(TEXT, TEXT_CASES);

const PY_TEXT_CASES = [
  ['python: a changed string in a constant fails', { 'a.py': 'LABEL = "Save"\n' }, { 'a.py': 'LABEL = "Save it"\n' }, 1],
  ['python: a changed message of print passes', { 'a.py': 'print("Save")\n' }, { 'a.py': 'print("Save it")\n' }, 0],
  ['python: a changed docstring fails', { 'a.py': 'def f():\n    "doc"\n    return 1\n' }, { 'a.py': 'def f():\n    "other"\n    return 1\n' }, 1],
  ['python: a changed dict key fails', { 'a.py': 'D = {"a": 1}\n' }, { 'a.py': 'D = {"b": 1}\n' }, 1],
  ['python: a changed string next to a changed name fails', { 'a.py': 'LABEL = "Save"\n' }, { 'a.py': 'TITLE = "Save it"\n' }, 1],
  ['python: a changed comparison fails', { 'a.py': 'x = y == "a"\n' }, { 'a.py': 'x = y == "b"\n' }, 1],
  ['python: a changed comment fails', { 'a.py': '# a\nx = "a"\n' }, { 'a.py': '# b\nx = "a"\n' }, 1],
  ['python: a changed number fails', { 'a.py': 'x = 1\n' }, { 'a.py': 'x = 2\n' }, 1],
];
// A string inside an operand of a comparison, however the operand wraps it, is code in TypeScript
// and in Python alike.
TEXT_CASES.push(
  tsCase('export const f = (x: string, c: boolean) => x === (c ? "a" : "z");', 'export const f = (x: string, c: boolean) => x === (c ? "b" : "z");'),
  tsCase('export const f = (x: string, c: boolean) => x === (c ? "a" : "z");', 'export const f = (x: string, c: boolean) => x === (c ? "a" : "y");'),
  tsCase('export const f = (x: string, c: string) => x === (c || "a");', 'export const f = (x: string, c: string) => x === (c || "b");'),
  tsCase('export const f = (x: string, c: string) => x === (c ?? "a");', 'export const f = (x: string, c: string) => x === (c ?? "b");'),
  tsCase('export const f = (x: string) => x !== ("a" + "b");', 'export const f = (x: string) => x !== ("a" + "c");'),
  tsCase('export const f = (x: string) => x === (("a") as string);', 'export const f = (x: string) => x === (("b") as string);'),
  // the right side of && is no operand of the comparison, and no display position either
  tsCase('export const f = (x: string, c: string) => x === c && "Yes";', 'export const f = (x: string, c: string) => x === c && "Sure";'),
);
const pyCase = (before, after, expected = 1) => [`python: ${after.trim().slice(0, 60)}`,
  { 'a.py': `${before}\n` }, { 'a.py': `${after}\n` }, expected];
PY_TEXT_CASES.push(
  pyCase('role = get()\nif role == "admin":\n    pass', 'role = get()\nif role == "guest":\n    pass'),
  pyCase('x = y != "a"', 'x = y != "b"'),
  pyCase('x = "a" in y', 'x = "b" in y'),
  pyCase('x = y in ["a", "b"]', 'x = y in ["a", "c"]'),
  pyCase('x = y in {"a", "b"}', 'x = y in {"a", "c"}'),
  pyCase('x = y.index("a")', 'x = y.index("b")'),
  pyCase('x = y.startswith("a")', 'x = y.startswith("b")'),
  pyCase('x = y.endswith("a")', 'x = y.endswith("b")'),
  pyCase('x = d.get("a")', 'x = d.get("b")'),
  pyCase('x = re.match("a", y)', 'x = re.match("b", y)'),
  pyCase('match x:\n    case "a":\n        pass', 'match x:\n    case "b":\n        pass'),
  pyCase('match x:\n    case "a":\n        y = "One"', 'match x:\n    case "a":\n        y = "First"'),
  pyCase('x = y == ("a" if c else "z")', 'x = y == ("b" if c else "z")'),
  pyCase('x = y == ("a" if c else "z")', 'x = y == ("a" if c else "y")'),
  pyCase('x = y == (c or "a")', 'x = y == (c or "b")'),
  pyCase('x = y != ("a" + "b")', 'x = y != ("a" + "c")'),
  pyCase('x = y == c and "Yes"', 'x = y == c and "Sure"'),
  pyCase('x: "A" = 1', 'x: "B" = 1'),
  pyCase('def f(a: "A"):\n    pass', 'def f(a: "B"):\n    pass'),
  pyCase('def f() -> "A":\n    pass', 'def f() -> "B":\n    pass'),
  pyCase('eval("a()")', 'eval("b()")'),
  pyCase('exec("a()")', 'exec("b()")'),
  pyCase('os.system("ls")', 'os.system("pwd")'),
  pyCase('subprocess.run(["ls", "-la"])', 'subprocess.run(["ls", "-lh"])'),
  pyCase('subprocess.check_output("ls", shell=True)', 'subprocess.check_output("pwd", shell=True)'),
  pyCase('cur.execute("a")', 'cur.execute("b")'),
  pyCase('requests.get("a")', 'requests.get("b")'),
  pyCase('__import__("a")', '__import__("b")'),
  pyCase('x = soup.select("a")', 'x = soup.select("b")'),
  pyCase('x = driver.find_element("a")', 'x = driver.find_element("b")'),
  pyCase('print("See https://a.example")', 'print("See https://b.example")'),
  pyCase('print("Hello")', 'print("<b>Hello</b>")'),
  pyCase('print("Hello")', 'print("Hello {{ name }}")'),
  pyCase('print("Hello")', 'print("select * from users")'),
  pyCase('print("Hello")', 'print("rm -rf /tmp/x")'),
  pyCase('print("/etc/hosts")', 'print("/etc/passwd")'),
  pyCase('print("Saved")', 'print("Saved.")', 0),
  pyCase('print("Saved")', 'print("Saved the file")', 0),
  pyCase('sys.exit("Failed")', 'sys.exit("Failed to save")'),
  pyCase('raise ValueError("bad")', 'raise ValueError("bad value")', 0),
  pyCase('parser.add_argument("--count", help="Count")', 'parser.add_argument("--count", help="Total")'),
  pyCase('parser.add_argument("--count", help="Count")', 'parser.add_argument("--total", help="Count")'),
);
// A match statement needs Python 3.10.
const NO_MATCH = NO_PYTHON || (PYTHON_MINOR < 10 ? 'match needs Python 3.10' : false);
cases(TEXT, PY_TEXT_CASES.filter(([name]) => !name.includes('match x:')), NO_PYTHON);
cases(TEXT, PY_TEXT_CASES.filter(([name]) => name.includes('match x:')), NO_MATCH);

// ---- display positions ------------------------------------------------------------------------
// A changed string passes only when it sits directly in a display position of kind_data of
// short-path.json (lib/display-positions.cjs): JSX text, an attribute or a prop with a listed name,
// the text argument of an output call, an error constructor or a translation call. Each row is
// [name, before, after]. The deny list applies on top, on the string before and after.

const jsxApp = (body) => (/\breturn\b/.test(body) ? `export const A = () => { ${body} };`
  : `export const A = () => ${body};`);
const PLACE = (file, wrap) => ([name, before, after], expected) => [`${file}: ${name}`,
  { [file]: `${wrap(before)}\n` }, { [file]: `${wrap(after)}\n` }, expected];
const tsxCase = PLACE('a.tsx', jsxApp);
const jsCase = PLACE('a.js', (code) => code);
const tsStatement = PLACE('a.ts', (code) => code);
const jsxFileCase = PLACE('a.jsx', jsxApp);
const pyStatement = PLACE('a.py', (code) => code);
const htmlCase = PLACE('a.html', h);

const JSX_PASS = [
  ['jsx text', '<b>Save</b>', '<b>Save it</b>'],
  ['jsx text in a fragment', '<>Save</>', '<>Save it</>'],
  ['a string as a jsx child', '<b>{"Save"}</b>', '<b>{"Save it"}</b>'],
  ['title', '<b title="Save">x</b>', '<b title="Save it">x</b>'],
  ['alt', '<img alt="Logo" />', '<img alt="Company logo" />'],
  ['placeholder', '<input placeholder="Name" />', '<input placeholder="Your name" />'],
  ['label', '<option label="One" />', '<option label="First" />'],
  ['aria-label', '<b aria-label="Close">x</b>', '<b aria-label="Close it">x</b>'],
  ['aria-description', '<b aria-description="Closes">x</b>', '<b aria-description="Closes it">x</b>'],
  ['an attribute with a string in braces', '<b title={"Save"}>x</b>', '<b title={"Save it"}>x</b>'],
  ['an attribute with a template with no substitution', '<b title={`Save`}>x</b>', '<b title={`Save it`}>x</b>'],
  ['a component prop label', '<Button label="Save" />', '<Button label="Save it" />'],
  ['a component prop title', '<Card title="Save" />', '<Card title="Save it" />'],
  ['a component prop text', '<Hint text="Save" />', '<Hint text="Save it" />'],
  ['a component prop message', '<Note message="Save" />', '<Note message="Save it" />'],
  ['a component prop description', '<Card description="Save" />', '<Card description="Save it" />'],
  ['a component prop placeholder', '<Field placeholder="Save" />', '<Field placeholder="Save it" />'],
  ['a prop of a member component', '<Menu.Item label="Save" />', '<Menu.Item label="Save it" />'],
  ['a prop with a string in braces', '<Button label={"Save"} />', '<Button label={"Save it"} />'],
];
const JSX_FAIL = [
  ['a string bound to a name first', 'const s = "Save"; return <b title={s}>x</b>;', 'const s = "Save it"; return <b title={s}>x</b>;'],
  ['a constant used as jsx child', 'const s = "Save"; return <b>{s}</b>;', 'const s = "Save it"; return <b>{s}</b>;'],
  ['a prop named permission', '<Button permission="read" />', '<Button permission="write" />'],
  ['a prop named endpoint', '<Button endpoint="read" />', '<Button endpoint="write" />'],
  ['a prop named srcDoc', '<Frame srcDoc="read" />', '<Frame srcDoc="write" />'],
  ['a prop named sandbox', '<Frame sandbox="read" />', '<Frame sandbox="write" />'],
  ['a prop named value', '<Field value="read" />', '<Field value="write" />'],
  ['a prop named hint', '<Field hint="read" />', '<Field hint="write" />'],
  ['a prop of a plain element', '<div message="read" />', '<div message="write" />'],
  ['a data attribute', '<b data-x="read" />', '<b data-x="write" />'],
  ['text of a script', '<script>go</script>', '<script>x=1</script>'],
  ['a string in braces in a script', '<script>{"go"}</script>', '<script>{"x=1"}</script>'],
  ['text of a style', '<style>go</style>', '<style>x</style>'],
  ['a string in braces in a style', '<style>{"go"}</style>', '<style>{"x"}</style>'],
  ['text of a noscript', '<noscript>go</noscript>', '<noscript>x</noscript>'],
  ['a string in braces in a noscript', '<noscript>{"go"}</noscript>', '<noscript>{"x"}</noscript>'],
  ['a title of a link', '<link title="a" />', '<link title="b" />'],
  ['a title of a style', '<style title="a" />', '<style title="b" />'],
  ['an attribute value that is a concatenation', '<b title={"Save" + "x"}>x</b>', '<b title={"Save" + "y"}>x</b>'],
  ['an attribute value that is a condition', '<b title={c ? "Save" : "x"}>x</b>', '<b title={c ? "Save it" : "x"}>x</b>'],
  ['an attribute value in parentheses', '<b title={("Save")}>x</b>', '<b title={("Save it")}>x</b>'],
  ['an attribute value that is a template with a substitution', '<b title={`Save ${n}`}>x</b>', '<b title={`Save it ${n}`}>x</b>'],
  ['a jsx child that is a condition', '<b>{c && "Save"}</b>', '<b>{c && "Save it"}</b>'],
  ['a jsx child that is a concatenation', '<b>{"a" + "Save"}</b>', '<b>{"a" + "Save it"}</b>'],
  ['a comparison operand in an attribute', '<b title={x === "a" ? "b" : "c"}>x</b>', '<b title={x === "z" ? "b" : "c"}>x</b>'],
  ['a key of an object in an attribute', '<b title={o["a"]}>x</b>', '<b title={o["b"]}>x</b>'],
  ['an object value in a style', '<b style={{ content: "a" }}>x</b>', '<b style={{ content: "b" }}>x</b>'],
  ['a label in an object', '<Button {...{ label: "Save" }} />', '<Button {...{ label: "Save it" }} />'],
  ['a class name', '<b className="Save">x</b>', '<b className="Save it">x</b>'],
  ['jsx text with a link', '<b>Save</b>', '<b>See https://a.example</b>'],
  ['jsx text that had a link', '<b>See https://a.example</b>', '<b>Save</b>'],
  ['a title with markup', '<b title="Save">x</b>', '<b title="<i>Save</i>">x</b>'],
  ['a title with a template expression', '<b title="Save">x</b>', '<b title="Save {{n}}">x</b>'],
  ['a prop that had shell syntax', '<Button label="a; b" />', '<Button label="Save" />'],
  ['a prop with a path', '<Button label="Save" />', '<Button label="/etc/passwd" />'],
];

const CALL_PASS = [
  ['console.log', 'console.log("Saved");', 'console.log("Saved it");'],
  ['console.error', 'console.error("Failed");', 'console.error("Failed to save");'],
  ['console.warn', 'console.warn("Careful");', 'console.warn("Careful now");'],
  ['a template with no substitution', 'console.log(`Saved`);', 'console.log(`Saved it`);'],
  ['throw new Error', 'throw new Error("Failed");', 'throw new Error("Failed to save");'],
  ['Error without new', 'throw Error("Failed");', 'throw Error("Failed to save");'],
  ['a subclass of Error', 'throw new TypeError("Failed");', 'throw new TypeError("Failed to save");'],
  ['an error that is thrown by a call with a bare name', 'throw RunError("Failed");', 'throw RunError("Failed to save");'],
  ['an error that a call returns', 'reject(new Error("Failed"));', 'reject(new Error("Failed to save"));'],
  ['an error with a second argument', 'throw new Error("Failed", { cause: e });', 'throw new Error("Failed to save", { cause: e });'],
  ['the default text of t', 't("save.label", "Save");', 't("save.label", "Save it");'],
  ['the default text of i18n.t', 'i18n.t("save.label", "Save");', 'i18n.t("save.label", "Save it");'],
  ['the default text of t with a third argument', 't("save.label", "Save", { n: 1 });', 't("save.label", "Save it", { n: 1 });'],
];
const CALL_FAIL = [
  ['the key of t', 't("save.label", "Save");', 't("save.title", "Save");'],
  ['the key of t with no default text', 't("save.label");', 't("save.title");'],
  ['the key and the text of t, changed together', 't("save.label", "Save");', 't("save.title", "Save it");'],
  ['the text of gettext, which is its key', 'gettext("Save");', 'gettext("Save it");'],
  ['the text of _, which is its key', '_("Save");', '_("Save it");'],
  ['the first argument of i18n.t with no default text', 'i18n.t("Save");', 'i18n.t("Save it");'],
  ['a message from a variable', 'const m = "Saved"; console.log(m);', 'const m = "Saved it"; console.log(m);'],
  ['a message that is a concatenation', 'console.log("Saved " + "it");', 'console.log("Saved " + "that");'],
  ['a message that is a template with a substitution', 'console.log(`Saved ${n}`);', 'console.log(`Saved it ${n}`);'],
  ['a message in parentheses', 'console.log(("Saved"));', 'console.log(("Saved it"));'],
  ['a message in a condition', 'console.log(c ? "Saved" : "x");', 'console.log(c ? "Saved it" : "x");'],
  ['a message in a comparison', 'console.log(x === "a");', 'console.log(x === "b");'],
  ['a message in a list', 'console.log(["Saved"]);', 'console.log(["Saved it"]);'],
  ['a message after a spread', 'console.log(...a, "Saved");', 'console.log(...a, "Saved it");'],
  ['the second argument of console.log', 'console.log("Saved", "x");', 'console.log("Saved", "y");'],
  ['a method of another object', 'logger.info("Saved");', 'logger.info("Saved it");'],
  ['a call that is no output call', 'alert("Saved");', 'alert("Saved it");'],
  ['print, which JavaScript has no text for', 'const print = eval; print("1");', 'const print = eval; print("process");'],
  ['an error class of a module', 'throw new errors.HttpError("Failed");', 'throw new errors.HttpError("Failed to save");'],
  ['a member class made with new', 'export const e = new net.Error("a");', 'export const e = new net.Error("b");'],
  ['a method whose name is Error', 'x.Error("a");', 'x.Error("b");'],
  ['a call of an error class outside a throw', 'RunError("ls");', 'RunError("id");'],
  ['a decorator whose name ends with Error', '@ValidationError("a")\nclass A {}', '@ValidationError("b")\nclass A {}'],
  ['a function whose name ends with Error', 'form.setError("email");', 'form.setError("phone");'],
  ['a handler whose name ends with Error', 'handleError("email");', 'handleError("phone");'],
  ['a check whose name ends with Error', 'hasError("email");', 'hasError("phone");'],
  ['the label of a console timer', 'console.time("load");', 'console.time("boot");'],
  ['the label of a console counter', 'console.count("load");', 'console.count("boot");'],
  ['a string of a new object', 'throw new Failure("Failed");', 'throw new Failure("Failed to save");'],
  ['a string in a list that an error class gets', 'throw new Error(["Failed"]);', 'throw new Error(["Failed to save"]);'],
  ['a message with a link', 'console.log("Saved");', 'console.log("Saved at https://a.example");'],
  ['a message that had SQL', 'console.log("select a from b");', 'console.log("Saved");'],
  ['an error message with shell syntax', 'throw new Error("Failed");', 'throw new Error("a; b");'],
  ['a default text with a template expression', 't("k", "Saved");', 't("k", "Saved {{n}}");'],
  ['a default text with a path', 't("k", "Saved");', 't("k", "../Saved");'],
  ['a key of an object', 'export const o = { "Save": 1 };', 'export const o = { "Save it": 1 };'],
  ['a value of an object', 'export const o = { label: "Save" };', 'export const o = { label: "Save it" };'],
  ['a comparison operand', 'export const f = (x: string) => x === "Save";', 'export const f = (x: string) => x === "Save it";'],
  ['an element of a list', 'export const l = ["Save"];', 'export const l = ["Save it"];'],
];

const PY_PASS = [
  ['print', 'print("Saved")', 'print("Saved it")'],
  ['print with a keyword argument', 'print("Saved", end="")', 'print("Saved it", end="")'],
  ['two literals that follow each other', 'print("Saved" " it")', 'print("Saved" " that")'],
  ['logging.info', 'logging.info("Saved")', 'logging.info("Saved it")'],
  ['logging.error', 'logging.error("Failed")', 'logging.error("Failed to save")'],
  ['the message of logging.log', 'logging.log(logging.INFO, "Saved")', 'logging.log(logging.INFO, "Saved it")'],
  ['raise ValueError', 'raise ValueError("bad")', 'raise ValueError("bad value")'],
  ['raise Exception', 'raise Exception("bad")', 'raise Exception("bad value")'],
  ['raise a class that ends with Exception', 'raise AppException("bad")', 'raise AppException("bad value")'],
  ['raise a class of a module', 'raise errors.AppError("bad")', 'raise errors.AppError("bad value")'],
  ['raise from another error', 'raise ValueError("bad") from e', 'raise ValueError("bad value") from e'],
  ['the default text of t', 't("save.label", "Save")', 't("save.label", "Save it")'],
  ['the default text of i18n.t', 'i18n.t("save.label", "Save")', 'i18n.t("save.label", "Save it")'],
];
const PY_FAIL = [
  ['a constant', 'LABEL = "Save"', 'LABEL = "Save it"'],
  ['a message from a variable', 'm = "Saved"\nprint(m)', 'm = "Saved it"\nprint(m)'],
  ['an error that no raise uses', 'e = ValueError("bad")', 'e = ValueError("bad value")'],
  ['an error that a call gets', 'f(ValueError("bad"))', 'f(ValueError("bad value"))'],
  ['raise a class that is no error', 'raise Stop("bad")', 'raise Stop("bad value")'],
  ['the key of t', 't("save.label", "Save")', 't("save.title", "Save")'],
  ['the text of gettext, which is its key', 'gettext("Save")', 'gettext("Save it")'],
  ['the text of _, which is its key', '_("Save")', '_("Save it")'],
  ['t with no default text', 't("Save")', 't("Save it")'],
  ['a method of another object', 'logger.info("Saved")', 'logger.info("Saved it")'],
  ['the name of a logger', 'logging.getLogger("audit")', 'logging.getLogger("billing")'],
  ['the file of a log handler', 'logging.FileHandler("out")', 'logging.FileHandler("in")'],
  ['the name of a log level', 'logging.getLevelName("INFO")', 'logging.getLevelName("DEBUG")'],
  ['the level of logging.log', 'logging.log("INFO", "Saved")', 'logging.log("DEBUG", "Saved")'],
  ['a function whose name ends with Error', 'setError("a")', 'setError("b")'],
  ['a message that is a concatenation', 'print("Saved " + "it")', 'print("Saved " + "that")'],
  ['a message that is an f-string', 'print(f"Saved {n}")', 'print(f"Saved it {n}")'],
  ['a message that is a condition', 'print("Saved" if c else "x")', 'print("Saved it" if c else "x")'],
  ['a message in a comparison', 'print(x == "a")', 'print(x == "b")'],
  ['a message after a star argument', 'print(*a, "Saved")', 'print(*a, "Saved it")'],
  ['the second argument of print', 'print("Saved", "x")', 'print("Saved", "y")'],
  ['the message of sys.exit', 'sys.exit("Failed")', 'sys.exit("Failed to save")'],
  ['a docstring', 'def f():\n    "Saves"\n    return 1', 'def f():\n    "Saves it"\n    return 1'],
  ['a key of a dict', 'D = {"a": 1}', 'D = {"b": 1}'],
  ['a value of a dict', 'D = {"a": "Save"}', 'D = {"a": "Save it"}'],
  ['a comparison operand', 'x = y == "Save"', 'x = y == "Save it"'],
  ['a message with a link', 'print("Saved")', 'print("Saved at https://a.example")'],
  ['a message that had markup', 'print("<b>a</b>")', 'print("Saved")'],
  ['an error message with a template expression', 'raise ValueError("bad")', 'raise ValueError("bad {{n}}")'],
  ['an error message with SQL', 'raise ValueError("bad")', 'raise ValueError("select a from b")'],
  ['a default text with a path', 't("k", "Saved")', 't("k", "/etc/Saved")'],
];

const HTML_PASS = [
  ['text', '<p>Hi</p>', '<p>Hello</p>'],
  ['title', '<p title="a">x</p>', '<p title="b">x</p>'],
  ['alt', '<img alt="a">', '<img alt="b">'],
  ['placeholder', '<input placeholder="a">', '<input placeholder="b">'],
  ['label', '<option label="a">x</option>', '<option label="b">x</option>'],
  ['aria-label', '<p aria-label="a">x</p>', '<p aria-label="b">x</p>'],
  ['aria-description', '<p aria-description="a">x</p>', '<p aria-description="b">x</p>'],
  ['an attribute name in capitals', '<p TITLE="a">x</p>', '<p TITLE="b">x</p>'],
];
const HTML_FAIL = [
  ['value', '<input value="a">', '<input value="b">'],
  ['hint', '<p hint="a">x</p>', '<p hint="b">x</p>'],
  ['content', '<meta name="a" content="a">', '<meta name="a" content="b">'],
  ['aria-labelledby', '<p aria-labelledby="a">x</p>', '<p aria-labelledby="b">x</p>'],
  ['data-title', '<p data-title="a">x</p>', '<p data-title="b">x</p>'],
  ['message of a custom element', '<my-card message="a">x</my-card>', '<my-card message="b">x</my-card>'],
  ['title of a link', '<link rel="alternate stylesheet" title="a" href="a.css">', '<link rel="alternate stylesheet" title="b" href="a.css">'],
  ['title of a style', '<style title="a">p {}</style>', '<style title="b">p {}</style>'],
  ['a title with a link', '<p title="a">x</p>', '<p title="see https://a.example">x</p>'],
  ['a title with markup', '<p title="a">x</p>', '<p title="<b>a</b>">x</p>'],
  ['a text with a template expression', '<p>Hi</p>', '<p>Hi {{ name }}</p>'],
];

const POSITION_CASES = [
  ...JSX_PASS.map((row) => tsxCase(row, 0)), ...JSX_FAIL.map((row) => tsxCase(row, 1)),
  ...JSX_PASS.slice(0, 3).map((row) => jsxFileCase(row, 0)),
  ...CALL_PASS.map((row) => tsStatement(row, 0)), ...CALL_FAIL.map((row) => tsStatement(row, 1)),
  ...CALL_PASS.slice(0, 3).map((row) => jsCase(row, 0)),
  ...HTML_PASS.map((row) => htmlCase(row, 0)), ...HTML_FAIL.map((row) => htmlCase(row, 1)),
];
cases(TEXT, POSITION_CASES);
cases(TEXT, [...PY_PASS.map((row) => pyStatement(row, 0)),
  ...PY_FAIL.map((row) => pyStatement(row, 1))], NO_PYTHON);

// A changed label and a changed constant in one file fail: only the display positions mask.
test('display positions: a changed label next to a changed constant fails', { skip: NO_PARSERS }, () => {
  const base = 'export const A = () => <b title="Save">Save</b>;\nexport const K = "a";\n';
  const found = run(TEXT, { 'a.tsx': base }, { 'a.tsx': r(r(base, '"Save"', '"Save it"'), '"a"', '"b"') });
  assert.equal(found.length, 1);
});

// The data of kind_data and the matcher of the names in the data.
test('display positions: the names of kind_data match as lib/display-positions.cjs says', () => {
  const { matches, argumentOf } = require(path.join(SKILL, 'lib/display-positions.cjs'));
  assert.equal(matches('print', 'print'), true);
  assert.equal(matches('print', 'a.print'), false);
  assert.equal(matches('console.*', 'console.log'), true);
  assert.equal(matches('console.*', 'console'), false);
  assert.equal(matches('console.*', 'console.a.b'), false);
  assert.equal(matches('console.*', 'consoles.log'), false);
  assert.equal(matches('*Error', 'Error'), true);
  assert.equal(matches('*Error', 'errors.HttpError'), true);
  assert.equal(matches('*Error', 'ErrorBox'), false);
  assert.equal(matches('*Error', 'setError'), false);
  assert.equal(matches('*Error', 'form.handleError'), false);
  const { javascript, python } = LISTS.kindData[TEXT];
  assert.equal(argumentOf(javascript.i18n_calls, 't'), 1);
  assert.equal(argumentOf(javascript.i18n_calls, 'gettext'), null);
  assert.equal(argumentOf(python.error_calls, 'AppException'), 0);
  assert.equal(argumentOf(javascript.error_calls, 'AppException'), null);
});

// Each member of the entry of a text value in a code file beyond attributes, props and deny is
// the table of a parser plugin of the harness, which checks it.
test('display positions: a parser plugin claims each call table of kind_data', () => {
  const claimed = LISTS.plugins.flatMap((one) => one.kindData[TEXT] || []).sort();
  assert.deepEqual(Object.keys(LISTS.kindData[TEXT]).filter((key) =>
    !['attributes', 'props', 'deny'].includes(key)).sort(), claimed);
});

// A position is added by data alone: with one more attribute in kind_data, the plugin that
// dumps TypeScript masks that attribute, and with one more output call, the one that dumps
// Python masks its text. The data of short-path.json masks neither.
test('display positions: a position added to kind_data needs no change of code', { skip: NO_PARSERS || NO_PYTHON }, () => {
  const entry = JSON.parse(JSON.stringify(LISTS.kindData[TEXT]));
  entry.attributes.push('tooltip');
  entry.python.output_calls.emit = 0;
  const dump = (file, kindData, text) => {
    const chosen = parsers.pluginFor(LISTS.plugins, file, 'text', false);
    return parsers.dumper({ ...chosen, mode: 'text', given: { dir: PARSERS, env: ENV,
      programs: new Map() }, data: parsers.dataOf(chosen.plugin, 'text', kindData) })(
      Buffer.from(text)).dump;
  };
  const added = { [TEXT]: entry };
  const one = 'export const A = () => <b tooltip="Save">x</b>;\n';
  const two = one.replace('Save', 'Save it');
  assert.equal(dump('a.tsx', added, one), dump('a.tsx', added, two));
  assert.notEqual(dump('a.tsx', LISTS.kindData, one), dump('a.tsx', LISTS.kindData, two));
  assert.equal(dump('a.py', added, 'emit("Save")\n'), dump('a.py', added, 'emit("Save it")\n'));
  assert.notEqual(dump('a.py', LISTS.kindData, 'emit("Save")\n'),
    dump('a.py', LISTS.kindData, 'emit("Save it")\n'));
});

// A kind_data entry in a form that the proofs do not read is a fault of the module, with the
// reason: short-path.cjs checks attributes, props and deny when it loads, and trackLists checks
// the call tables by the plugins that claim them.
test('display positions: a malformed entry of kind_data has a finding with its reason', () => {
  const copy = path.join(tmp, 'skill-form');
  fs.cpSync(SKILL, copy, { recursive: true });
  const file = path.join(copy, 'short-path.json');
  const good = JSON.parse(fs.readFileSync(file, 'utf8'));
  const load = () => {
    for (const name of Object.keys(require.cache)) {
      if (name.startsWith(copy)) delete require.cache[name];
    }
    return require(path.join(copy, 'workflow-checks.cjs'))(LIBRARY).proof
      .trackLists({ extensions: () => ({}), plugin: CORE });
  };
  const broken = [
    [(d) => { d.attributes = ['two words']; }, /attributes has a name that is no name of an attribute/],
    [(d) => { delete d.props; }, /has no props/],
    [(d) => { d.python.output_calls.print = -1; }, /python output_calls has for "print" no index from 0 to 9, or null/],
    [(d) => { d.javascript.error_calls['*'] = 0; }, /javascript error_calls has the name "\*", no callee/],
    [(d) => { d.javascript.extra = {}; }, /javascript has the key "extra"/],
    [(d) => { d.extra = {}; }, /the entry "a text value in a code file" has the key "extra"\.$/],
    [(d) => { d.python = 3; }, /python is a number, not an object/],
    [(d) => { delete d.python; }, /has no python\.$/],
    [(d) => { d.deny = []; }, /deny is no list of texts on one line/],
    [(d) => { d.deny = ['(']; }, /deny has "\(", no regular expression for a non-empty text/],
    [(d) => { d.deny = ['a?']; }, /deny has "a\?", no regular expression for a non-empty text: it matches the empty text/],
  ];
  for (const [change, why] of broken) {
    const data = JSON.parse(JSON.stringify(good));
    change(data.kind_data[TEXT]);
    fs.writeFileSync(file, JSON.stringify(data));
    assert.throws(load, (error) => why.test(error.message), String(why));
  }
  fs.writeFileSync(file, JSON.stringify(good));
  load();
});

test('a text value in a shell file has no proof', { skip: NO_PARSERS }, () => {
  const found = run(TEXT, { 'a.sh': 'echo "a"\n' }, { 'a.sh': 'echo "b"\n' });
  assert.match(found.join('\n'), /^Propose the standard track: "a\.sh" has no text value proof yet\./);
});

// ---- look-only changes ----------------------------------------------------------------------

const CSS = '.btn {\n  color: #333;\n  padding: 4px 8px;\n  border-radius: 2px;\n  box-shadow: 0 1px 2px #000;\n  display: block;\n  width: 100px;\n}\n';
const SCSS = '$primary: #333;\n$sidebar-width: 200px;\n.btn {\n  color: $primary;\n  &:hover { color: darken($primary, 10%); }\n}\n';
const TOKENS = JSON.stringify({ color: { primary: { $value: '#333333', $type: 'color' } },
  size: { sidebar: { $value: '200px', $type: 'dimension' } },
  note: { $description: 'Used for text.' } }, null, 2);
const CSSINJS = "export const Button = styled.button`\n  color: red;\n  padding: 4px;\n`;\nexport const s = { color: 'red', padding: 4, width: 10 };\n";
const CLASSES = 'export const A = () => <div className="p-2 text-red-500 hover:bg-white">x</div>;\n';

const LOOK_CASES = [
  ['a CSS file whose only change is a color value passes', { 'a.css': CSS }, { 'a.css': r(CSS, '#333', '#444') }, 0],
  ['a changed display declaration fails', { 'a.css': CSS }, { 'a.css': r(CSS, 'display: block', 'display: flex') }, 1],
  ['a changed width fails', { 'a.css': CSS }, { 'a.css': r(CSS, 'width: 100px', 'width: 120px') }, 1],
  ['a changed padding passes', { 'a.css': CSS }, { 'a.css': r(CSS, 'padding: 4px 8px', 'padding: 6px 10px') }, 0],
  ['a changed border-radius passes', { 'a.css': CSS }, { 'a.css': r(CSS, 'border-radius: 2px', 'border-radius: 4px') }, 0],
  ['a changed box-shadow passes', { 'a.css': CSS }, { 'a.css': r(CSS, '0 1px 2px #000', '0 2px 4px #111') }, 0],
  ['a changed selector fails', { 'a.css': CSS }, { 'a.css': r(CSS, '.btn', '.button') }, 1],
  ['a new declaration fails', { 'a.css': CSS }, { 'a.css': r(CSS, 'display: block;', 'display: block;\n  margin: 0;') }, 1],
  ['a changed value that loads a file fails', { 'a.css': 'a { background: #fff; }\n' }, { 'a.css': 'a { background: url(a.png); }\n' }, 1],
  ['a changed comment fails', { 'a.css': `/* a */\n${CSS}` }, { 'a.css': `/* b */\n${CSS}` }, 1],
  ['a changed !important fails', { 'a.css': 'a { color: red; }\n' }, { 'a.css': 'a { color: red !important; }\n' }, 1],
  ['a changed @font-face fails', { 'a.css': '@font-face { font-family: X; src: local(a); font-weight: 400; }\na { color: red; }\n' }, { 'a.css': '@font-face { font-family: X; src: local(a); font-weight: 700; }\na { color: red; }\n' }, 1],
  ['a changed font file fails', { 'a.woff2': 'a' }, { 'a.woff2': 'b' }, 1],
  ['a changed content declaration fails', { 'a.css': 'a::before { content: "a"; }\n' }, { 'a.css': 'a::before { content: "b"; }\n' }, 1],
  ['a changed SCSS variable passes', { 'a.scss': SCSS }, { 'a.scss': r(SCSS, '$primary: #333', '$primary: #444') }, 0],
  ['a changed SCSS variable of a width fails', { 'a.scss': SCSS }, { 'a.scss': r(SCSS, '200px', '300px') }, 1],
  ['a changed argument of a Sass function fails: darken is no colour function of the table', { 'a.scss': SCSS }, { 'a.scss': r(SCSS, '10%', '20%') }, 1],
  ['a changed CSS variable passes', { 'a.css': ':root { --color-primary: #333; --sidebar-width: 200px; }\n' }, { 'a.css': ':root { --color-primary: #444; --sidebar-width: 200px; }\n' }, 0],
  ['a changed CSS variable of a width fails', { 'a.css': ':root { --color-primary: #333; --sidebar-width: 200px; }\n' }, { 'a.css': ':root { --color-primary: #333; --sidebar-width: 300px; }\n' }, 1],
  ['a changed design token colour passes', { 'design/colors.tokens.json': TOKENS }, { 'design/colors.tokens.json': r(TOKENS, '#333333', '#444444') }, 0],
  ['a changed design token dimension fails', { 'design/colors.tokens.json': TOKENS }, { 'design/colors.tokens.json': r(TOKENS, '200px', '300px') }, 1],
  ['a changed design token description fails', { 'design/colors.tokens.json': TOKENS }, { 'design/colors.tokens.json': r(TOKENS, 'Used for text.', 'Used for all text.') }, 1],
  ['a changed design token type fails', { 'design/colors.tokens.json': TOKENS }, { 'design/colors.tokens.json': r(TOKENS, '"color"', '"dimension"') }, 1],
  ['a JSON file that is no token file fails', { 'data.json': TOKENS }, { 'data.json': r(TOKENS, '#333333', '#444444') }, 1],
  ['a CSS-in-JS colour change passes', { 'a.ts': CSSINJS }, { 'a.ts': r(r(CSSINJS, 'color: red;', 'color: blue;'), "color: 'red'", "color: 'blue'") }, 0],
  ['a CSS-in-JS width change fails', { 'a.ts': CSSINJS }, { 'a.ts': r(CSSINJS, 'width: 10', 'width: 12') }, 1],
  ['a CSS-in-JS display change in a template fails', { 'a.ts': CSSINJS }, { 'a.ts': r(CSSINJS, 'padding: 4px;', 'padding: 4px; display: none;') }, 1],
  ['a CSS-in-JS padding change passes', { 'a.ts': CSSINJS }, { 'a.ts': r(CSSINJS, 'padding: 4,', 'padding: 8,') }, 0],
  ['text-red-500 to text-blue-600 passes', { 'a.tsx': CLASSES }, { 'a.tsx': r(CLASSES, 'text-red-500', 'text-blue-600') }, 0],
  ['a swap with a variant and an opacity passes', { 'a.tsx': CLASSES }, { 'a.tsx': r(CLASSES, 'hover:bg-white', 'hover:bg-slate-100/50') }, 0],
  ['p-2 to flex fails', { 'a.tsx': CLASSES }, { 'a.tsx': r(CLASSES, 'p-2', 'flex') }, 1],
  ['p-2 to m-2 fails', { 'a.tsx': CLASSES }, { 'a.tsx': r(CLASSES, 'p-2', 'm-2') }, 1],
  ['p-2 to px-2 fails', { 'a.tsx': CLASSES }, { 'a.tsx': r(CLASSES, 'p-2', 'px-2') }, 1],
  ['p-2 to p-4 passes', { 'a.tsx': CLASSES }, { 'a.tsx': r(CLASSES, 'p-2', 'p-4') }, 0],
  ['text-red-500 to text-sm fails', { 'a.tsx': CLASSES }, { 'a.tsx': r(CLASSES, 'text-red-500', 'text-sm') }, 1],
  ['a changed variant fails', { 'a.tsx': CLASSES }, { 'a.tsx': r(CLASSES, 'hover:bg-white', 'focus:bg-white') }, 1],
  ['an added class fails', { 'a.tsx': CLASSES }, { 'a.tsx': r(CLASSES, 'p-2 ', 'p-2 m-2 ') }, 1],
  ['a class that the table lacks fails', { 'a.tsx': CLASSES }, { 'a.tsx': r(CLASSES, 'p-2', 'p-[3px]') }, 1],
  ['html: a class swap passes', { 'a.html': h('<p class="text-red-500">x</p>') }, { 'a.html': h('<p class="text-blue-600">x</p>') }, 0],
  ['html: a style attribute colour passes', { 'a.html': h('<p style="color: red">x</p>') }, { 'a.html': h('<p style="color: blue">x</p>') }, 0],
  ['html: a style attribute display fails', { 'a.html': h('<p style="color: red">x</p>') }, { 'a.html': h('<p style="color: red; display: none">x</p>') }, 1],
  ['html: a style element colour passes', { 'a.html': h('<style>a { color: red; }</style>') }, { 'a.html': h('<style>a { color: blue; }</style>') }, 0],
  ['html: a changed text fails', { 'a.html': h('<p>Hi</p>') }, { 'a.html': h('<p>Hello</p>') }, 1],
  ['a changed string of a code file fails', { 'a.ts': "export const a = 'x';\n" }, { 'a.ts': "export const a = 'y';\n" }, 1],
  ['sql has no look proof', { 'a.sql': 'SELECT 1;\n' }, { 'a.sql': 'SELECT 2;\n' }, 1],
];
// A look value that calls a function other than a colour, number or length function fails.
for (const value of ['image-set("a.png" 1x)', 'src("a.png")', 'element(#a)', 'paint(x)',
  'cross-fade(url(a.png), url(b.png), 50%)', 'image(url(a.png))', 'linear-gradient(red, blue)',
  'url(a.png) no-repeat', 'URL( a.png )']) {
  LOOK_CASES.push([`a value with ${value.split('(')[0]} fails`, { 'a.css': 'a { background: #fff; }\n' },
    { 'a.css': `a { background: ${value}; }\n` }, 1]);
}
for (const [prop, value] of [['color', 'color-mix(in srgb, red 50%, blue)'],
  ['padding', 'calc(1px + var(--gap))'], ['color', 'rgb(0 0 0 / 50%)'], ['margin', 'clamp(1px, 2vw, 3px)']]) {
  LOOK_CASES.push([`a value with ${value.split('(')[0]} passes`, { 'a.css': `a { ${prop}: #fff; }\n` },
    { 'a.css': `a { ${prop}: ${value}; }\n` }, 0]);
}
LOOK_CASES.push(
  ['a value and spaces in CSS', { 'a.css': 'a{color:red}\n' }, { 'a.css': 'a { color: blue }\n' }, 1],
  ['a value and an indentation in CSS', { 'a.css': 'a {\n  color: red;\n}\n' }, { 'a.css': 'a {\n    color: blue;\n}\n' }, 1],
  ['a value in CSS with the same layout passes', { 'a.css': 'a { color : red ; }\n' }, { 'a.css': 'a { color : blue ; }\n' }, 0],
  ['a value and spaces in SCSS', { 'a.scss': '$a:#333;\n' }, { 'a.scss': '$a: #444;\n' }, 1],
  ['a class and spaces in a tag', { 'a.tsx': 'export const A = <div className="p-2">x</div>;\n' }, { 'a.tsx': 'export const A = <div  className="p-4">x</div>;\n' }, 1],
  ['a design token and an indentation', { 'a.tokens.json': '{\n  "c": { "$value": "#333", "$type": "color" }\n}\n' }, { 'a.tokens.json': '{\n    "c": { "$value": "#444", "$type": "color" }\n}\n' }, 1],
  ['a design token with the same layout passes', { 'a.tokens.json': '{\n  "c": { "$value": "#333", "$type": "color" }\n}\n' }, { 'a.tokens.json': '{\n  "c": { "$value": "#4444", "$type": "color" }\n}\n' }, 0],
  ['a CSS-in-JS value and spaces', { 'a.ts': "export const s = { color: 'red' };\n" }, { 'a.ts': "export const s = {color: 'blue'};\n" }, 1],
  ['a CSS-in-JS template value and spaces', { 'a.ts': 'export const B = css`color:red;`;\n' }, { 'a.ts': 'export const B = css`color: blue;`;\n' }, 1],
  ['a class with an arbitrary value ends with a bracket', { 'a.tsx': 'export const A = <div className="text-[#fff] p-2">x</div>;\n' }, { 'a.tsx': 'export const A = <div className="text-[#000] p-2">x</div>;\n' }, 1],
);
cases(LOOK, LOOK_CASES);

test('a token file nested 5000 levels is the finding to propose the standard track', { skip: NO_PARSERS }, () => {
  const nest = (leaf) => `{"a":${'['.repeat(5000)}"${leaf}"${']'.repeat(5000)}}\n`;
  const found = run(LOOK, { 'a.tokens.json': nest('x') }, { 'a.tokens.json': nest('y') });
  assert.equal(found.length, 1);
  assert.match(found[0], /^Propose the standard track: "a\.tokens\.json" nests too deeply\.\nAt (?:the start commit|HEAD), parse error: it nests deeper than 64 levels\./);
  // 64 levels are read.
  const shallow = (leaf) => `{"a":${'['.repeat(30)}"${leaf}"${']'.repeat(30)}}\n`;
  const few = run(LOOK, { 'a.tokens.json': shallow('x') }, { 'a.tokens.json': shallow('y') });
  assert.ok(!/nests too deeply/.test(few.join('\n')), few.join('\n'));
});

test('a class that the table lacks says to propose the standard track', { skip: NO_PARSERS }, () => {
  const found = run(LOOK, { 'a.tsx': CLASSES }, { 'a.tsx': r(CLASSES, 'p-2', 'flex') });
  assert.equal(found.length, 1);
  assert.match(found[0], /^Propose the standard track: the class "flex" is not a look-only class\./);
});

test('a class with an arbitrary value is named whole, with its brackets', { skip: NO_PARSERS }, () => {
  const base = 'export const A = <div className="text-[#fff]">x</div>;\n';
  const found = run(LOOK, { 'a.tsx': base }, { 'a.tsx': r(base, 'text-[#fff]', 'text-[#000]') });
  assert.equal(found.length, 1);
  assert.match(found[0], /^Propose the standard track: the class "text-\[#fff\]" is not a look-only class\./);
  const html = '<p class="text-[#fff]">x</p>';
  const inHtml = run(LOOK, { 'a.html': h(html) }, { 'a.html': h(r(html, '[#fff]', '[#000]')) });
  assert.match(inHtml[0], /^Propose the standard track: the class "text-\[#fff\]" is not a look-only class\./);
});

test('a layout change names the code that changed', { skip: NO_PARSERS }, () => {
  const found = run(LOOK, { 'a.css': CSS }, { 'a.css': r(CSS, 'display: block', 'display: flex') });
  assert.equal(found.length, 1);
  assert.match(found[0], /^Take the change to code out of "a\.css": only look values may change\.\n.*DECL display: block became DECL display: flex\.$/);
});

// ---- the folder of the parsers ---------------------------------------------------------------

test('a checkout with a node_modules folder of the same names changes no result', { skip: NO_PARSERS }, () => {
  // A package of the checkout that always fails, and one that always passes, are never loaded:
  // the proof loads the parsers from the folder that it is given, by absolute path.
  const trap = "throw new Error('loaded from the checkout');\n";
  const lie = "module.exports = new Proxy({}, { get() { throw new Error('the checkout'); } });\n";
  for (const [name, body] of [['typescript', trap], ['postcss', lie], ['parse5', trap]]) {
    const base = { [`node_modules/${name}/index.js`]: body,
      [`node_modules/${name}/package.json`]: JSON.stringify({ name, main: 'index.js' }),
      'a.ts': SHOWN, 'a.css': CSS, 'a.html': h('<p>Hi</p>') };
    const head = { ...base, 'a.ts': r(SHOWN, "'Save'", "'Save it'") };
    assert.deepEqual(run(TEXT, base, head), [], name);
    const bad = { ...base, 'a.ts': r(SHOWN, 'console.log', 'console.info') };
    assert.equal(run(TEXT, base, bad).length > 0, true, name);
    const css = { ...base, 'a.css': r(CSS, '#333', '#444') };
    assert.deepEqual(run(LOOK, base, css).filter((line) => !/node_modules/.test(line)), [], name);
  }
});

test('the parsers folder is missing: the push has a finding, the end has none', () => {
  const base = { 'a.ts': LABEL };
  const head = { 'a.ts': r(LABEL, "'Save'", "'Save it'") };
  const gone = path.join(tmp, 'no-parsers');
  const found = run(TEXT, base, head, { dir: gone });
  assert.equal(found.length, 1);
  assert.match(found[0], /^Propose the standard track: the parsers are not installed\.\n.*has no typescript, which the proof of "a\.ts" needs\./);
  assert.deepEqual(run(TEXT, base, head, { dir: gone, leave: true }), []);
  // A folder with some packages leaves only the others.
  const some = path.join(tmp, 'some-parsers');
  fs.mkdirSync(path.join(some, 'typescript'), { recursive: true });
  fs.writeFileSync(path.join(some, 'typescript', 'package.json'), '{}');
  const partly = run(LOOK, { 'a.css': CSS }, { 'a.css': r(CSS, '#333', '#444') }, { dir: some });
  assert.match(partly[0], /has no postcss/);
});

test('no variable and no flag changes the folder of the parsers', () => {
  for (const file of ['lib/proof-parsers.cjs', 'lib/parse-dump.cjs', 'lib/proof.cjs']) {
    const source = fs.readFileSync(path.join(SKILL, file), 'utf8');
    assert.ok(!/NODE_PATH|process\.env\.[A-Z_]*PARSERS|\/opt\/qory/.test(source), file);
  }
  // The plugins load each package with load, by its path in the folder, never with require.
  for (const file of ['lib/parse-dump.cjs', ...fs.readdirSync(PLUGINS).filter((name) =>
    name.endsWith('.cjs')).map((name) => path.join(PLUGINS, name))]) {
    const source = fs.readFileSync(path.resolve(SKILL, file), 'utf8');
    assert.ok(!/require\('(?:typescript|postcss|parse5|libpg-query|postcss-scss|web-tree-sitter[^']*)'\)/.test(source),
      file);
    assert.ok(!/NODE_PATH|process\.env/.test(source), file);
  }
});

// ---- the dumps of each parser ------------------------------------------------------------------
// scripts/testdata/parser-dumps/<language>/ holds files and their dumps in each mode of the
// proof, <file>.<mode>.dump, as the parsers made them before they moved into plugin files: a
// plugin that dumps another text changes what the proofs pass. The shell and Python dumps
// depend on the interpreter, so they are compared only with the versions in versions.json.
const DUMPS = path.join(__dirname, 'testdata/parser-dumps');
const DUMP_VERSIONS = JSON.parse(fs.readFileSync(path.join(DUMPS, 'versions.json'), 'utf8'));
const DUMP_MODES = {
  ts: ['comment', 'text', 'look'], tsx: ['comment', 'text', 'look'],
  js: ['comment', 'text', 'look'], jsx: ['comment', 'text', 'look'], sql: ['comment'],
  html: ['comment', 'text', 'look'], css: ['look'], scss: ['look'], tokens: ['look'],
  sh: ['comment'], py: ['comment', 'text'],
};

// dumpOf returns the dump of bytes, a file of language, in mode, by the plugin that the proof
// picks for it.
function dumpOf(language, mode, bytes) {
  const file = language === 'tokens' ? 'a.json' : `a.${language}`;
  const chosen = parsers.pluginFor(LISTS.plugins, file, mode, language === 'tokens');
  const got = parsers.dumper({ ...chosen, mode, given: { dir: PARSERS, env: ENV,
    programs: new Map() }, data: parsers.dataOf(chosen.plugin, mode, LISTS.kindData) })(bytes);
  assert.equal(got.problem, undefined);
  return got.dump;
}

const BASH_COMMAND = require(path.join(PLUGINS, 'sh.cjs')).needs.program.command;
const DUMP_SKIP = {
  sh: versionOf(BASH_COMMAND, ['-c', 'echo "${BASH_VERSINFO[0]}.${BASH_VERSINFO[1]}"']) !==
    DUMP_VERSIONS.bash ? `the dumps are of bash ${DUMP_VERSIONS.bash}`
    : !rootOnly(BASH_COMMAND) ? 'a user other than root can change bash' : false,
  py: NO_PYTHON || (PYTHON === DUMP_VERSIONS.python ? false
    : `the dumps are of Python ${DUMP_VERSIONS.python}`),
};
for (const [language, modes] of Object.entries(DUMP_MODES)) {
  const folder = path.join(DUMPS, language);
  for (const name of fs.readdirSync(folder).filter((one) => !one.endsWith('.dump'))) {
    for (const mode of modes) {
      test(`the ${mode} dump of ${language}/${name} is the one in testdata`,
        { skip: DUMP_SKIP[language] ?? NO_PARSERS }, () => {
          const got = dumpOf(language, mode, fs.readFileSync(path.join(folder, name)));
          assert.equal(got, fs.readFileSync(path.join(folder, `${name}.${mode}.dump`), 'latin1'));
        });
    }
  }
}

// ---- the plugins of modules ----------------------------------------------------------------------

const { readTrusted, treeHash } = require(path.join(MODULES,
  'core/skills/running-a-workflow/lib/registry.cjs'));
const FAKE = `module.exports = { id: 'fake', extensions: { '.fake': 'fake' }, modes: ['comment'],
  needs: { packages: { fake: [] } }, kindData: {}, validate: () => null,
  dump: ({ text }) => [text.replace(/#.*$/gm, '')] };
`;
// pluginHome returns { plugin, trusted }: the plugin folder of a home whose modules are core and,
// for each key of byModule, a module with each file of its value in its folder parsers, and
// core's trusted list with the hash of each such folder.
let homes = 0;
function pluginHome(byModule) {
  const modules = path.join(tmp, `plugin-home-${++homes}`, 'modules');
  fs.mkdirSync(path.join(modules, 'core'), { recursive: true });
  fs.writeFileSync(path.join(modules, 'core', 'qory-module.yaml'), 'name: core\n');
  for (const [name, files] of Object.entries(byModule)) {
    fs.mkdirSync(path.join(modules, name, 'parsers'), { recursive: true });
    for (const [file, text] of Object.entries(files)) {
      fs.writeFileSync(path.join(modules, name, 'parsers', file), text);
    }
  }
  return { plugin: path.join(modules, 'core'), trusted: [...readTrusted(),
    ...Object.keys(byModule).map((name) => treeHash(path.join(modules, name, 'parsers')))] };
}

test('parser plugins: a module adds a language with one plugin file', () => {
  // Catches: a language that only shared code can add.
  const { plugin, trusted } = pluginHome({ fakes: { 'fake.cjs': FAKE } });
  const list = parsers.plugins(plugin, trusted);
  assert.deepEqual(list.map((one) => [one.id, one.module]), [['fake', 'fakes']]);
  const chosen = parsers.pluginFor(list, 'src/a.FAKE', 'comment', false);
  assert.equal(chosen.variant, 'fake');
  assert.equal(parsers.pluginFor(list, 'src/a.fake', 'text', false), null);
  const change = (before, after) => parsers.change({ ...chosen, mode: 'comment', data: {},
    before: Buffer.from(before), after: Buffer.from(after), given: { dir: PARSERS, env: ENV,
      programs: new Map() } });
  assert.deepEqual(change('a # one\n', 'a # two\n'), []);
  assert.equal(change('a # one\n', 'b # one\n')[0].fix, 'code');
  // A module that core does not trust adds no plugin.
  assert.deepEqual(parsers.plugins(plugin), []);
});

test('parser plugins: a claim that two plugins make is a fault', () => {
  const faults = [
    [{ one: { 'fake.cjs': FAKE }, two: { 'other.cjs': FAKE.replace("id: 'fake'", "id: 'other'") } },
      /^Remove parsers\/other\.cjs from the module two, or parsers\/fake\.cjs from the module one\.$/,
      'Both plugins claim the extension ".fake".'],
  ];
  for (const [byModule, fix, why] of faults) {
    const { plugin, trusted } = pluginHome(byModule);
    assert.throws(() => parsers.plugins(plugin, trusted), (error) => {
      assert.match(error.message, fix);
      assert.deepEqual(error.more, [why]);
      return true;
    });
  }
});

test('parser plugins: an interpreter that is missing or too old stops the check with exit 3', () => {
  // Catches: a check that goes on without the interpreter of a proof, as main stops it.
  const program = (command, version) => FAKE.replace("needs: { packages: { fake: [] } }",
    `needs: { program: { command: ${JSON.stringify(command)}, version: '${version}', ` +
    "versionArgs: ['-c', 'echo 3.1'] } }");
  const missing = (command) => [`Run the proof where ${command} exists.`,
    `${command} is the interpreter that the proof runs, and it is missing.`];
  const old = (command, version) => [`Run the proof where ${command} ${version} or later exists.`,
    `${command} is the interpreter that the proof runs, and it is version 3.1.`];
  for (const [command, version, stop] of [['/bin/sh', '3.1', null], ['/bin/sh', '3.2', old],
    ['/nonexistent/sh', '1.0', missing], ['sh', '3.0', null], ['no-such-program', '1.0', missing]]) {
    const { plugin, trusted } = pluginHome({ one: { 'fake.cjs': program(command, version) } });
    const [one] = parsers.plugins(plugin, trusted);
    const lack = () => parsers.missing(one, 'fake', { env: ENV, programs: new Map() });
    if (!stop) {
      assert.equal(lack(), null, command);
      continue;
    }
    assert.throws(lack, (error) => {
      assert.ok(error instanceof LIBRARY.Missing, command);
      assert.deepEqual([error.message, ...error.more], stop(command, version));
      return true;
    });
  }
});

// A deny pattern is data: one more in kind_data makes a string in a display position code.
test('the deny list: a pattern added to kind_data makes a string code', { skip: NO_PARSERS }, () => {
  const entry = JSON.parse(JSON.stringify(LISTS.kindData[TEXT]));
  entry.deny.push(String.raw`\bsave\b`);
  const chosen = parsers.pluginFor(LISTS.plugins, 'a.tsx', 'text', false);
  const dump = (kindData) => parsers.dumper({ ...chosen, mode: 'text', given: { dir: PARSERS,
    env: ENV, programs: new Map() }, data: parsers.dataOf(chosen.plugin, 'text', kindData) })(
    Buffer.from('export const A = () => <b title="Save">x</b>;\n')).dump;
  assert.match(dump(LISTS.kindData), /StringLiteral STR/);
  assert.doesNotMatch(dump({ [TEXT]: entry }), /StringLiteral STR/);
});

// ---- comments: the languages with a grammar ----------------------------------------------------

// Each language has a file with text that is not ASCII before a comment and with the marks of a
// comment in a string, then the changes [from, to] of a comment, of code and of a directive, and
// a file that does not parse.
const LANGUAGES = {
  go: ['a.go', '//go:build linux\n\npackage a\n\n// Größe returns a size.\nfunc F() string {\n' +
    '\ts := "é // no /* no */" /* inline */ // after\n\treturn s\n}\n',
  [/inline/, 'other'], [/\/\/ no/, '// yes'], [/linux/, 'darwin'], 'package a\n\nfunc F( {\n'],
  rust: ['a.rs', '/// Größe of a.\n///\n/// ```\n/// assert_eq!(a::f(), "x");\n/// ```\npub fn f() ' +
    '-> &\'static str {\n    // plain\n    "é // no /* no */" // after\n}\n',
  [/plain/, 'other'], [/\/\/ no/, '// yes'], [/assert_eq/, 'assert_ne'], 'pub fn f( {\n'],
  java: ['A.java', '/** Größe. */\nclass A {\n  // NOPMD\n  String s = "é // no /* no */"; // after\n' +
    '  char c = \'/\'; /* tail */\n}\n',
  [/tail/, 'other'], [/\/\/ no/, '// yes'], [/NOPMD/, 'nothing'], 'class A {\n  int = ;\n}\n'],
  csharp: ['A.cs', '/// <summary>Größe.</summary>\nclass A {\n  // ReSharper restore All\n' +
    '  string s = @"é // no /* no */"; // after\n  string t = $"{1 /* in */}//";\n}\n',
  [/after/, 'other'], [/\/\/ no/, '// yes'], [/restore/, 'enable'], 'class A {\n  int = ;\n}\n'],
  ruby: ['a.rb', '# frozen_string_literal: true\n\n# Größe.\ndef f\n  s = "é # no #{1}" # after\n' +
    '  t = <<~TEXT\n    # no\n  TEXT\n  s + t\nend\n',
  [/after/, 'other'], [/é # no/, 'é # yes'], [/true/, 'false'], 'def f(\n  1 +\nend\n'],
  php: ['a.php', '<p>// é</p>\n<?php\n/** Größe. */\nfunction f() {\n  # phpcs:set a b\n' +
    '  return "é // no /* no */"; // after\n}\n',
  [/after/, 'other'], [/\/\/ no/, '// yes'], [/a b/, 'a c'], '<?php\nfunction f( {\n'],
  kotlin: ['a.kt', '/** Größe. */\nfun f(): String {\n  // ktlint: x\n' +
    '  val s = "é // no ${1 /* in */} /* no */" // after\n  return s\n}\n',
  [/after/, 'other'], [/\/\/ no/, '// yes'], [/: x/, ': y'], 'fun f( {\n'],
  swift: ['Package.swift', '// swift-tools-version:5.9\n\n/// Größe.\nfunc f() -> String {\n' +
    '  let s = "é // no /* no */" /* a /* b */ */ // after\n  return s\n}\n',
  [/after/, 'other'], [/\/\/ no/, '// yes'], [/5\.9/, '5.10'], 'func f( {\n'],
};

// swap returns text with change, [pattern, value], made once.
const swap = (text, [from, to]) => {
  assert.match(text, from);
  return text.replace(from, to);
};

for (const [language, [file, base, comment, code, directive, broken]] of
  Object.entries(LANGUAGES)) {
  test(`a comment in ${language}: comments alone pass`, { skip: NO_GRAMMARS }, () => {
    assert.deepEqual(run(COMMENT, { [file]: base }, { [file]: swap(base, comment) }), []);
    // The doc comment of the Rust file has a test.
    const found = run(COMMENT, { [file]: base }, { [file]: swap(base, [/Größe/, 'Eine Länge']) });
    assert.equal(found.length, language === 'rust' ? 1 : 0, found.join('\n'));
  });
  test(`a comment in ${language}: code, a directive and a file that does not parse fail`,
    { skip: NO_GRAMMARS }, () => {
      const first = (text, from = base) => run(COMMENT, { [file]: from }, { [file]: text })
        .map((one) => one.split('\n')[0]);
      assert.deepEqual(first(swap(base, code)),
        [`Take the change to code out of "${file}": only comments may change.`]);
      assert.deepEqual(first(swap(base, directive)),
        [`Take the change to a directive out of "${file}": a tool reads it.`]);
      assert.deepEqual(first(broken), [`Make "${file}" parse at both commits.`]);
      const [unread] = run(COMMENT, { [file]: broken }, { [file]: base });
      assert.match(unread, new RegExp(String.raw`^Propose the standard track: "${file}" has no ` +
        String.raw`comment proof yet\.\nAt the start commit, parse error: `));
    });
}

// commentFix returns the fix of the change from before to after, two texts of a file of language,
// by the grammars in folder: null when it passes, else directive, code, layout or parse.
function commentFix(file, before, after, folder = GRAMMARS, list = LISTS.plugins) {
  const { languages, lack } = parsers.grammarsOf(list, 'comment', folder);
  assert.equal(lack, null);
  const chosen = parsers.pluginFor(list, file, 'comment', false, languages);
  const found = parsers.change({ ...chosen, mode: 'comment', before: Buffer.from(before),
    after: Buffer.from(after), data: {}, given: { dir: PARSERS, env: ENV, programs: new Map() } });
  return found.length ? found[0].fix : null;
}

// Each row is [file, base, [from, to], expected].
const DIRECTIVES = {
  'Go, a build line': ['a.go', '// +build linux\n\npackage a\n', [/linux/, 'darwin'], 'directive'],
  'Go, the C code of cgo': ['a.go', 'package a\n\n// #include <a.h>\n// int f();\nimport "C"\n',
    [/int/, 'long'], 'directive'],
  'Go, the C code of cgo in a list': ['a.go', 'package a\n\nimport (\n\t/*\n\tint f();\n\t*/\n\t"C"\n)\n',
    [/int/, 'long'], 'directive'],
  'Go, the comment of another import': ['a.go', 'package a\n\n// For its lists.\nimport "strings"\n',
    [/lists/, 'sets'], null],
  'Go, a line break that ends a statement': ['a.go',
    'package a\n\nfunc f() int {\n\treturn /* one */ 1\n}\n', [/one/, 'one\n'], 'code'],
  'Rust, a doc comment with no code': ['a.rs', '/// One.\nfn f() {}\n', [/One/, 'Two'], null],
  'Rust, the text of --help': ['a.rs',
    'use clap::Parser;\n\n#[derive(Parser)]\nstruct A {\n    /// The size.\n    size: u8,\n}\n',
    [/The size/, 'A size'], 'directive'],
  'Rust, a comment beside the text of --help': ['a.rs',
    'use clap::Parser;\n\n// One.\n#[derive(Parser)]\nstruct A;\n', [/One/, 'Two'], null],
  'Java, a translated escape': ['A.java', 'class A {\n  // one\n}\n', [/one/, '\\u000a int x;'],
    'directive'],
  'Ruby, a line above an encoding': ['a.rb', '# one\n# encoding: utf-8\nx = 1\n',
    [/# one/, '# one\n# two'], 'directive'],
  'PHP, the end of PHP in a comment': ['A.php', '<?php\n// one\n$x = 1;\n', [/one/, 'one ?> two'], 'code'],
  'Kotlin, a shebang': ['a.kts', '#!/usr/bin/env kotlin\nval x = 1\n', [/env kotlin/, 'env kotlinc'],
    'code'],
  'Go, a comment above the C code of cgo': ['a.go', 'package a\n\n// one\n\n// int f();\nimport "C"\n',
    [/one/, 'two'], null],
  'Go, a doc comment of a type of Kubernetes': ['a.go',
    'package a\n\n// +kubebuilder:object:root=true\n\ntype T struct {\n\t// One.\n\tSize int\n}\n',
    [/One/, 'Two'], 'directive'],
  'Go, a comment in a function beside a marker of Kubernetes': ['a.go',
    'package a\n\n// +kubebuilder:rbac:verbs=get\n\nfunc f() {\n\t// one\n\tg()\n}\n', [/one/, 'two'], null],
  'Go, white space beside a comment': ['a.go', 'package a\n\nvar x = 1 // one\n',
    [/x = 1 \/\/ one/, 'x =  1 // two'], 'layout'],
  'Rust, the text of --help with no name of clap': ['a.rs',
    'use super::Parser;\n\n#[derive(Debug, Parser)]\nstruct A {\n    /// One.\n    size: u8,\n}\n',
    [/One/, 'Two'], 'directive'],
  'Rust, the text of a command with no name of clap': ['a.rs',
    '#[derive(Subcommand)]\nenum A {\n    /// One.\n    Add,\n}\n', [/One/, 'Two'], 'directive'],
  'Rust, a doc comment in the call of a macro': ['a.rs', 'm!(\n    // one\n    x\n);\n',
    [/\/\/ one/, '/// one'], 'directive'],
  'Rust, a doc comment in a repetition of a macro': ['a.rs',
    'macro_rules! m {\n    ($($a:ident)*) => { $(\n        // one\n        struct $a;\n    )* };\n}\n',
    [/\/\/ one/, '/// one'], 'directive'],
  'Rust, a comment in the call of a macro': ['a.rs', 'm!(\n    // one\n    x\n);\n', [/one/, 'two'],
    null],
  'C#, a doc comment of an API controller': ['A.cs',
    '[ApiController]\nclass A {\n  /// <summary>One.</summary>\n  int F() => 1;\n}\n', [/One/, 'Two'],
    'directive'],
  'C#, a doc comment of several lines': ['A.cs',
    '/// <summary>\n/// One.\n/// </summary>\nclass A {}\n', [/One/, 'Two'], null],
  'Ruby, a comment after a backslash': ['a.rb', 'x = "a" \\\n  "b"\n', [/\n  /, '\n  # c\n  '],
    'directive'],
  'PHP, the description before a tag': ['A.php',
    '<?php\n/**\n * One.\n *\n * @param int $x\n */\nfunction f($x) {}\n', [/One\./, 'Two.\n * Three.'],
    null],
  'PHP, the type of a tag': ['A.php',
    '<?php\n/**\n * One.\n *\n * @param int $x\n */\nfunction f($x) {}\n', [/int/, 'string'], 'directive'],
  'PHP, the mark that opens a comment with a tag': ['A.php',
    '<?php\n/** @param int $x */\nfunction f($x) {}\n', [/\/\*\*/, '/*'], 'directive'],
  'PHP, text before a tag on its line': ['A.php', '<?php\n/** @var Foo[] */\n$x = [];\n',
    [/\/\*\* @var/, '/** The items @var'], 'directive'],
  'PHP, a third star before a tag': ['A.php', '<?php\n/** @var Foo[] */\n$x = [];\n',
    [/\/\*\* @var/, '/*** @var'], 'directive'],
  'PHP, no space before a tag': ['A.php', '<?php\n/** @var Foo[] */\n$x = [];\n',
    [/\/\*\* @var/, '/**@var'], 'directive'],
  'PHP, a third star above a tag': ['A.php', '<?php\n/**\n * @var Foo[]\n */\n$x = [];\n',
    [/\/\*\*/, '/***'], 'directive'],
  'PHP, text before a tag on a later line': ['ATest.php',
    '<?php\nclass ATest {\n  /**\n   * @dataProvider sizes\n   */\n  function testA() {}\n}\n',
    [/@dataProvider/, 'See @dataProvider'], 'directive'],
  'PHP, the last line of a heredoc': ['A.php', '<?php\n$x = <<<A\none\n# two\nA;\n', [/two/, 'three'],
    'code'],
  'PHP, the last line of a heredoc with a value': ['A.php', '<?php\n$x = <<<A\n$y\n// two\nA;\n',
    [/two/, 'three'], 'code'],
  'PHP, the text after the end of PHP': ['A.php', '<?php f(); ?>\n// a\n// one', [/one/, 'two'],
    'code'],
  'PHP, the data after the code': ['A.php', '<?php\n__halt_compiler();\n// one\n', [/one/, 'two'], 'code'],
  'Swift, a string with a value': ['a.swift', 'let x = "\\(y)/* one */"\n', [/one/, 'two'], 'code'],
  'Swift, a string with an escape': ['a.swift', 'let x = "\\n/* one */"\n', [/one/, 'two'], 'code'],
  'Swift, a string of several lines': ['a.swift', 'let x = """\na\n\n/* one */\nb\n"""\n',
    [/one/, 'two'], 'code'],
};
for (const [name, [file, base, change, expected]] of Object.entries(DIRECTIVES)) {
  test(`comments that count: ${name}`, { skip: NO_GRAMMARS }, () => {
    assert.equal(commentFix(file, base, swap(base, change)), expected);
  });
}

// Each row is [file, before, after]: the grammar and the compiler disagree on the end of a comment
// of after, or a reader may, so the comment is a directive.
const SAME = '    // a\n    g();\n    // b\n';
const NETFX = (text) => `class A {\n  void F() {\n#if NETFX\n    G();\n    ${text}\n#endif\n  }\n}\n`;
const ENDS = {
  'Rust, a block comment in another': ['a.rs', `fn f() {\n${SAME}}\n`,
    'fn f() {\n    /*//*/\n    g();\n    // */ */\n}\n'],
  'Rust, four slashes': ['a.rs', '// a\nfn h() {}\n// b\n', '//// /*\nfn h() {}\n// */\n'],
  'Rust, a letter that the grammar cuts': ['a.rs', '// a\nmod h;\n// b\n', '/* /Ī */\nmod h;\n// */\n'],
  'Ruby, =beginx': ['a.rb', '# a\ng\n', '=beginx\n=end\ng\n'],
  'Ruby, =endx': ['a.rb', '# a\ng\n# b\n', '=begin\n=endx\ng\n=begin\nb\n=end\n'],
  'Ruby, =end in a line': ['a.rb', '# a\ng\n# b\n', '=begin\nx =end\ng\n=begin\nb\n=end\n'],
  'PHP, ??> before a new tag': ['A.php', '<?php\n// a\n', '<?php\n// a ??><?php h();\n'],
  'PHP, ??>': ['A.php', '<?php\n// a\n', '<?php\n// a ??> b\n'],
  'C#, #endif in a comment': ['A.cs', NETFX('// old'),
    NETFX('/* old\n\ufeff#endif\n    K();\n\ufeff#if NETFX\n*/')],
  'C#, # after U+0085': ['A.cs', 'class A {\n/* x */\n}\n', 'class A {\n/* x\u0085# y */\n}\n'],
  'C#, # after U+001A': ['A.cs', 'class A {\n/* x */\n}\n', 'class A {\n/* x\n\u001a# y */\n}\n'],
  'C#, U+2028 after a line comment': ['A.cs', 'class A {\n// x\n}\n', 'class A {\n// x\u2028int y;\n}\n'],
  'Java, CR alone': ['A.java', 'class A {\n// x\rint y;\n}\n', 'class A {\n// x\rint z;\n}\n'],
};
for (const [name, [file, before, after]] of Object.entries(ENDS)) {
  test(`the end of a comment: ${name}`, { skip: NO_GRAMMARS }, () => {
    assert.equal(commentFix(file, before, after), 'directive');
  });
}

// The file that has the comment of a row of PATTERNS in place of %.
const AROUND = { '.go': 'package a\n\n%\nvar x = 1\n', '.rs': '%\nfn f() {}\n', '.rb': '%\nx = 1\n',
  '.java': 'class A {\n%\n  int x;\n}\n', '.cs': 'class A {\n%\n  int x;\n}\n',
  '.php': '<?php\n%\nf();\n', '.kt': '%\nval x = 1\n', '.swift': '%\nlet x = 1\n' };
// Each row is [file, comment], one for each pattern of a directive in parsers/lexer.cjs, with a
// comment that no other pattern matches.
const PATTERNS = [
  ['a.go', '// nosec G101'], ['a.rb', '#!/usr/bin/env ruby'], ['a.swift', '// swiftlint:enable all'],
  ['A.java', '// clang-format off'], ['a.go', '// cspell:words qory'], ['A.java', '// language=JSON'],
  ['a.rs', '// LCOV_EXCL_LINE'], ['a.go', '// SPDX-License-Identifier: MIT'], ['a.rs', '// @generated'],
  ['a.go', '// Code generated by mockgen. DO NOT EDIT.'],
  ['a.rb', '# renovate: datasource=ruby-version depName=ruby'],
  ['a.rb', '# x-release-please-start-version'], ['a.rs', '// ANCHOR: one'],
  ['A.cs', "/// <include file='a.xml' path='x'/>"], ['A.cs', '// <auto-generated/>'],
  ['A.cs', '// ReSharper restore All'], ['A.cs', '//css_reference a.dll'],
  ['A.cs', '/// <response code="200">One.</response>'],
  ['a.go', '//go-sumtype:decl T'], ['a.go', '// +build linux'], ['a.go', '//line b.go 10'],
  ['a.go', '//export f'], ['a.go', '// @Param id path int true "One"'], ['a.go', '// Deprecated: Use g.'],
  ['a.go', '// want "one"'], ['a.go', '// Unordered output:\n// one'],
  ['a.go', '// One.\n// swagger:model size'], ['a.go', '// Size is ENUM(one, two)'],
  ['A.java', '// \\u000a int y;'], ['A.java', '/*-{ g(); }-*/'], ['A.java', '/** @deprecated */'],
  ['A.java', '//DEPS a:b:1'], ['A.java', '// fall through'], ['A.java', '// CHECKSTYLE:ON'],
  ['A.java', '// NOPMD'], ['A.java', '//$NON-NLS-1$'], ['A.java', '// spotless:off'],
  ['A.java', '/*@Nullable*/'], ['A.java', '/* size= */'], ['a.kt', '//DEPS a:b:1'], ['a.kt', '// spotless:off'],
  ['A.php', '// phpcs:set A b c'], ['A.php', '// fall through'], ['A.php', '// no break'],
  ['A.php', '/* translators: %s: a name */'], ['A.php', '/**\n * Title: One\n * Slug: a/one\n */'],
  ['A.php', '/** @dataProvider sizes */'],
  ['a.rb', '# encoding: utf-8'], ['a.rb', '# -*- warn-indent: true -*-'], ['a.rb', '#: (Integer) -> void'],
  ['a.rb', '# :nocov:'], ['a.rb', "# i18n-tasks-use t('a.b')"], ['a.rb', '# @type var x: Integer'],
  ['a.rb', '# typed: true'], ['a.rs', '//@ run-pass'], ['a.rs', '// SAFETY: One.'],
  ['a.rs', '// cargo-deps: one="1.0"'], ['a.rs', '/// cbindgen:field-names=[a]'], ['a.rs', '/// ```\n/// f();\n/// ```'], ['a.rs', '/// One.\n///\n///\tf();'],
  ['a.rs', '/// One.\n///\n///     f();'], ['a.rs', '/** One.\n * ```\n * f();\n * ```\n */'],
  ['a.rs', '/** One.\n\n    f();\n*/'], ['a.rs', '/** One.\n *\n *     f();\n */'],
  ['a.swift', '// swift-tools-version:5.9'], ['a.swift', '// swiftformat:options --indent 2'],
  ['a.swift', '// sourcery: AutoEquatable'], ['a.swift', '/// @mockable'],
];
for (const [file, comment] of PATTERNS) {
  test(`a comment that a tool reads: ${file}: ${JSON.stringify(comment)}`, { skip: NO_GRAMMARS }, () => {
    const found = AROUND[path.extname(file)].replace('%', () => comment);
    // The same file with a plain comment, so that the comment itself is what counts.
    const plain = AROUND[path.extname(file)].replace('%', () =>
      (file.endsWith('.rb') ? '# one' : '// one'));
    assert.equal(commentFix(file, plain, found), 'directive');
  });
}

test('grammars: a language that grammars.json adds needs no change of code', { skip: NO_GRAMMARS }, () => {
  const folder = path.join(tmp, 'made-grammars');
  fs.mkdirSync(folder);
  fs.copyFileSync(path.join(GRAMMARS, 'go.wasm'), path.join(folder, 'made.wasm'));
  fs.writeFileSync(path.join(folder, 'grammars.json'), JSON.stringify({ made: { file: 'made.wasm',
    extensions: ['.made'], comment_types: ['comment'] } }));
  const base = 'package a\n\n// one\nvar x = 1\n';
  assert.equal(commentFix('a.made', base, swap(base, [/one/, 'two']), folder), null);
  assert.equal(commentFix('a.made', base, swap(base, [/= 1/, '= 2']), folder), 'code');
  assert.equal(commentFix('a.made', base, swap(base, [/one/, 'nosec']), folder), 'directive');
  // A comment that starts with a mark that the plugin does not know is a directive.
  fs.writeFileSync(path.join(folder, 'grammars.json'), JSON.stringify({ made: { file: 'made.wasm',
    extensions: ['.made'], comment_types: ['package_clause'] } }));
  assert.equal(commentFix('a.made', base, swap(base, [/ a/, ' b']), folder), 'directive');
});

test('grammars: a plugin with the extension wins in its modes, and the grammar has the rest', () => {
  const folder = path.join(tmp, 'other-grammars');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'grammars.json'), JSON.stringify({ one: { file: 'one.wasm',
    extensions: ['.sql', '.css', '.one'], comment_types: ['comment'] } }));
  const list = LISTS.plugins;
  const { languages, lack } = parsers.grammarsOf(list, 'comment', folder);
  assert.equal(lack, null);
  const chosen = (file, mode) => {
    const got = parsers.pluginFor(list, file, mode, false, languages);
    return got && [got.plugin.id, got.variant];
  };
  assert.deepEqual(chosen('a.sql', 'comment'), ['sql', 'sql']);
  assert.deepEqual(chosen('a.css', 'look'), ['css', 'css']);
  assert.deepEqual(chosen('a.css', 'comment'), ['lexer', 'one']);
  assert.deepEqual(chosen('a.ONE', 'comment'), ['lexer', 'one']);
  assert.equal(chosen('a.one', 'text'), null);
  assert.ok(parsers.extensionsOf(list, 'comment', languages).includes('.one'));
  assert.deepEqual([...parsers.grammarsOf(list, 'text', folder).languages], []);
});

test('grammars: a folder that lacks a part, or a bad grammars.json, is the finding', () => {
  const entry = { file: 'one.wasm', extensions: ['.one'], comment_types: ['comment'] };
  const packages = path.join(tmp, 'grammar-packages');
  fs.mkdirSync(path.join(packages, 'web-tree-sitter'), { recursive: true });
  fs.writeFileSync(path.join(packages, 'web-tree-sitter', 'package.json'), '{}');
  for (const [text, lack] of [[null, 'valid grammars.json'], ['{', 'valid grammars.json'],
    [JSON.stringify({ one: entry }), 'one.wasm']]) {
    const grammars = fs.mkdtempSync(path.join(tmp, 'grammars-'));
    if (text !== null) fs.writeFileSync(path.join(grammars, 'grammars.json'), text);
    const change = [{ 'a.one': '# one\n1\n' }, { 'a.one': '# two\n1\n' }];
    assert.deepEqual(run(COMMENT, ...change, { dir: packages, grammars }),
      [`Propose the standard track: the parsers are not installed.\nThe folder ${grammars} has no ` +
        `${lack}, which the proof of "a.one" needs.`]);
    assert.deepEqual(run(COMMENT, ...change, { dir: packages, grammars, leave: true }), []);
  }
});

test('grammars: with no folder, a grammars.json of the working folder does not count', () => {
  const folder = fs.mkdtempSync(path.join(tmp, 'working-'));
  fs.writeFileSync(path.join(folder, 'grammars.json'), '{}');
  const from = process.cwd();
  process.chdir(folder);
  try {
    const { lack } = parsers.grammarsOf(LISTS.plugins, 'comment', null);
    assert.equal(lack && lack.cause, 'The inputs.json of the harness home has no qory.code_grammars');
  } finally {
    process.chdir(from);
  }
});

test('folders: a member of inputs.json that is no absolute path counts as none', () => {
  // Catches: the empty path that qory writes for a step container, read as the working folder.
  const { bindHome } = require(path.join(SKILL, 'lib/run-lists.cjs'));
  const home = path.join(tmp, 'folders-home');
  const { runHome } = require('./composed-home.js');
  const read = (members) => {
    runHome(home, members);
    const env = {};
    bindHome(env, home);
    return parsers.folders(env);
  };
  assert.deepEqual(read({ parsers_path: '/a/packages', code_grammars: '/a/grammars' }),
    { dir: '/a/packages', grammars: '/a/grammars' });
  assert.deepEqual(read({ parsers_path: '', code_grammars: 'grammars' }), { dir: null, grammars: null });
  assert.deepEqual(read({}), { dir: null, grammars: null });
});
