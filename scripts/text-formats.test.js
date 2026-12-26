// Tests of the text formats of translation files (lib/text-formats.cjs and the formats in the
// folder text-formats of software-factory): for each format, a reworded text keeps the keys and
// the layout, a changed key or layout shows, and a file of another form is a problem; and the
// loader takes a format of a trusted module and refuses a format of another shape or a second
// format with one id. The tests of yaml need its package, in /opt/qory/parsers/node_modules or in
// PROOF_TEST_PARSERS, and are skipped without it. scripts/check.sh runs them.
'use strict';

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const MODULES = path.join(__dirname, '../modules');
const { LIBRARY, readTrusted, treeHash } = require(path.join(MODULES,
  'core/skills/running-a-workflow/lib/registry.cjs'));
const SKILL = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
const { formats, loader } = require(path.join(SKILL, 'lib/text-formats.cjs'))(LIBRARY);
const { proof } = require(path.join(SKILL, 'workflow-checks.cjs'))(LIBRARY);
const { bindHome } = require(path.join(SKILL, 'lib/run-lists.cjs'));

const PARSERS = process.env.PROOF_TEST_PARSERS || '/opt/qory/parsers/node_modules';
const NO_YAML = fs.existsSync(path.join(PARSERS, 'yaml', 'package.json')) ? false
  : 'the package yaml is not installed';
const load = loader({}, { dir: PARSERS, grammars: PARSERS });

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'text-formats-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// CORE is the plugin folder of a harness home that qory composes.
const CORE = require('./composed-home.js').compose(path.join(tmp, 'home'));
const FORMATS = formats(CORE);

// Each format: a file, the file with a text reworded, with a key renamed, with other white space
// outside the texts, a file of another form, and the value of the first file.
const CASES = {
  json: {
    file: '{\n  "save": "Save",\n  "menu": { "open": "Open" }\n}\n',
    reworded: '{\n  "save": "Save it",\n  "menu": { "open": "Open" }\n}\n',
    renamed: '{\n  "store": "Save",\n  "menu": { "open": "Open" }\n}\n',
    spaced: '{\n    "save": "Save",\n  "menu": { "open": "Open" }\n}\n',
    broken: '{ "save": ',
    value: { save: 'Save', menu: { open: 'Open' } },
  },
  gettext: {
    file: 'msgid ""\nmsgstr ""\n"Language: de\\n"\n\n#: app.py:3\nmsgid "Save"\nmsgstr "Speichern"\n\n' +
      'msgctxt "menu"\nmsgid "Open"\nmsgstr ""\n"Öff"\n"nen"\n\nmsgid "One file"\n' +
      'msgid_plural "%d files"\nmsgstr[0] "Eine Datei"\nmsgstr[1] "%d Dateien"\n',
    reworded: 'msgid ""\nmsgstr ""\n"Language: de\\n"\n\n#: app.py:3\nmsgid "Save"\nmsgstr "Sichern"\n\n' +
      'msgctxt "menu"\nmsgid "Open"\nmsgstr ""\n"Öff"\n"nen"\n\nmsgid "One file"\n' +
      'msgid_plural "%d files"\nmsgstr[0] "Eine Datei"\nmsgstr[1] "%d Dateien"\n',
    renamed: 'msgid ""\nmsgstr ""\n"Language: de\\n"\n\n#: app.py:3\nmsgid "Store"\nmsgstr "Speichern"\n\n' +
      'msgctxt "menu"\nmsgid "Open"\nmsgstr ""\n"Öff"\n"nen"\n\nmsgid "One file"\n' +
      'msgid_plural "%d files"\nmsgstr[0] "Eine Datei"\nmsgstr[1] "%d Dateien"\n',
    // The header is no entry: a change to it changes the layout.
    spaced: 'msgid ""\nmsgstr ""\n"Language: fr\\n"\n\n#: app.py:3\nmsgid "Save"\nmsgstr "Speichern"\n\n' +
      'msgctxt "menu"\nmsgid "Open"\nmsgstr ""\n"Öff"\n"nen"\n\nmsgid "One file"\n' +
      'msgid_plural "%d files"\nmsgstr[0] "Eine Datei"\nmsgstr[1] "%d Dateien"\n',
    broken: 'msgid "Save"\nmsgstr "Speichern\n',
    value: { Save: 'Speichern', 'menu\u0004Open': 'Öffnen',
      'One file': { 0: 'Eine Datei', 1: '%d Dateien' } },
  },
  properties: {
    file: '# Labels\nsave=Save\ngreet = Hello {0}, \\\n    welcome\ncaf\\u00e9: Caf\\u00e9\n',
    reworded: '# Labels\nsave=Save it\ngreet = Hello {0}, \\\n    welcome\ncaf\\u00e9: Caf\\u00e9\n',
    renamed: '# Labels\nstore=Save\ngreet = Hello {0}, \\\n    welcome\ncaf\\u00e9: Caf\\u00e9\n',
    spaced: '# Labels\n  save=Save\ngreet = Hello {0}, \\\n    welcome\ncaf\\u00e9: Caf\\u00e9\n',
    broken: 'save=Sa\\u00ve\n',
    value: { save: 'Save', greet: 'Hello {0}, welcome', café: 'Café' },
  },
  'android-xml': {
    file: '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <string name="save">Speichern</string>\n' +
      '  <plurals name="files">\n    <item quantity="one">%d Datei</item>\n' +
      '    <item quantity="other">%d Dateien</item>\n  </plurals>\n' +
      '  <string-array name="days"><item>Mo</item><item>Di</item></string-array>\n</resources>\n',
    reworded: '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <string name="save">Sichern</string>\n' +
      '  <plurals name="files">\n    <item quantity="one">%d Datei</item>\n' +
      '    <item quantity="other">%d Dateien</item>\n  </plurals>\n' +
      '  <string-array name="days"><item>Mo</item><item>Di</item></string-array>\n</resources>\n',
    renamed: '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <string name="store">Speichern</string>\n' +
      '  <plurals name="files">\n    <item quantity="one">%d Datei</item>\n' +
      '    <item quantity="other">%d Dateien</item>\n  </plurals>\n' +
      '  <string-array name="days"><item>Mo</item><item>Di</item></string-array>\n</resources>\n',
    spaced: '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string name="save">Speichern</string>\n' +
      '  <plurals name="files">\n    <item quantity="one">%d Datei</item>\n' +
      '    <item quantity="other">%d Dateien</item>\n  </plurals>\n' +
      '  <string-array name="days"><item>Mo</item><item>Di</item></string-array>\n</resources>\n',
    broken: '<resources>\n  <color name="accent">#fff</color>\n</resources>\n',
    value: { save: 'Speichern', files: { one: '%d Datei', other: '%d Dateien' }, days: ['Mo', 'Di'] },
  },
  yaml: {
    file: '# Labels\nsave: Save\nmenu:\n  open: "Open"\n  days: [Mo, Tu]\nhelp: |\n  One\n  two\n',
    reworded: '# Labels\nsave: Save it\nmenu:\n  open: "Open it"\n  days: [Mon, Tu]\nhelp: |\n  One\n  or\n  two\n',
    renamed: '# Labels\nstore: Save\nmenu:\n  open: "Open"\n  days: [Mo, Tu]\nhelp: |\n  One\n  two\n',
    spaced: '# Labels\nsave: Save\nmenu:\n    open: "Open"\n    days: [Mo, Tu]\nhelp: |\n  One\n  two\n',
    broken: 'save: "Save\n',
    value: { save: 'Save', menu: { open: 'Open', days: ['Mo', 'Tu'] }, help: 'One\ntwo\n' },
  },
};

// plain returns value with each object of no prototype as a plain object, to compare.
const plain = (value) => JSON.parse(JSON.stringify(value));

test('text formats: software-factory ships json, gettext, properties, android-xml and yaml', () => {
  assert.deepEqual([...FORMATS.keys()].sort(), Object.keys(CASES).sort());
});

for (const [id, one] of Object.entries(CASES)) {
  const skip = id === 'yaml' && NO_YAML;
  test(`text formats: ${id} reads the entries, and a reworded text keeps the keys and the layout`, { skip }, () => {
    const format = FORMATS.get(id);
    assert.deepEqual(plain(format.parse(one.file, load).value), one.value);
    const reworded = format.parse(one.reworded, load).value;
    assert.deepEqual(Object.keys(reworded), Object.keys(one.value));
    assert.notDeepEqual(plain(reworded), one.value);
    assert.equal(format.layout(one.reworded, load), format.layout(one.file, load));
  });

  test(`text formats: ${id} shows a renamed key, other white space and a file of another form`, { skip }, () => {
    const format = FORMATS.get(id);
    assert.notDeepEqual(Object.keys(format.parse(one.renamed, load).value), Object.keys(one.value));
    assert.notEqual(format.layout(one.spaced, load), format.layout(one.file, load));
    assert.match(format.parse(one.broken, load).problem, /\S/);
  });
}

test('text formats: gettext keeps the layout when a reword wraps a msgstr into more lines', () => {
  const format = FORMATS.get('gettext');
  const two = 'msgid "Open"\nmsgstr ""\n"Öffnen Sie "\n"die Datei"\n';
  const three = 'msgid "Open"\nmsgstr ""\n"Öffnen Sie "\n"die gespeicherte "\n"Datei"\n';
  assert.equal(format.layout(three), format.layout(two));
  assert.notEqual(format.layout(`${two}# note\n`), format.layout(two));
});

test('text formats: gettext lays out a file that starts with a byte order mark', () => {
  const format = FORMATS.get('gettext');
  const file = '\uFEFFmsgid "Save"\nmsgstr "Speichern"\n';
  assert.equal(format.layout(file.replace('Speichern', 'Sichern')), format.layout(file));
  assert.notEqual(format.layout(file), format.layout(file.slice(1)));
});

// yamlValue and yamlLayout return the value and the layout of a YAML text, and yamlProblem why
// it is no file of the format, or undefined.
const yamlValue = (text) => plain(FORMATS.get('yaml').parse(text, load).value);
const yamlLayout = (text) => FORMATS.get('yaml').layout(text, load);
const yamlProblem = (text) => FORMATS.get('yaml').parse(text, load).problem;

test('text formats: yaml has the types of JSON, by the core schema of YAML 1.2', { skip: NO_YAML }, () => {
  assert.deepEqual(yamlValue('a: no\nb: on\nc: 2026-01-01\nd: ! 12\ne: !!str 12\nf: "true"\n'),
    { a: 'no', b: 'on', c: '2026-01-01', d: '12', e: '12', f: 'true' });
  assert.deepEqual(yamlValue('a: 12\nb: 1.5\nc: true\nd: null\ne: ~\nf:\n404: {h}\n'),
    { a: 12, b: 1.5, c: true, d: null, e: null, f: null, 404: { h: null } });
  // An alias has the value of its anchor, and a merge key is a key as any other.
  assert.deepEqual(yamlValue('a: &x Save\nb: *x\nc: &y { d: Open }\ne:\n  <<: *y\n'),
    { a: 'Save', b: 'Save', c: { d: 'Open' }, e: { '<<': { d: 'Open' } } });
});

test('text formats: yaml keeps the layout when a text changes its words or its style', { skip: NO_YAML }, () => {
  const file = 'a: One # note\nb: Two\n';
  for (const value of ['Uno', "'Uno: 1'", '"Uno\\n1"', '"Uno\n  dos"', 'Uno\n  dos']) {
    assert.equal(yamlLayout(`a: ${value} # note\nb: Two\n`), yamlLayout(file), value);
  }
  for (const value of ['|\n  Uno\n  dos', '>-\n    Uno\n\n    dos', '|2-\n   Uno']) {
    assert.equal(yamlLayout(`a: ${value}\nb: Two\n`), yamlLayout('a: One\nb: Two\n'), value);
    assert.equal(yamlLayout(`a: ${value}\nb: Two\n`.replaceAll('\n', '\r\n')),
      yamlLayout('a: One\r\nb: Two\r\n'), `${value} with CRLF`);
  }
  assert.deepEqual(yamlValue('a: |\r\n  One\r\n  two\r\nb: >-\r\n  Three\r\n  four\r\n'),
    { a: 'One\ntwo\n', b: 'Three four' });
  assert.equal(yamlLayout('\uFEFFa: Uno\n'), yamlLayout('\uFEFFa: One\n'));
  assert.notEqual(yamlLayout('\uFEFFa: One\n'), yamlLayout('a: One\n'));
});

test('text formats: yaml shows each change outside the texts in the layout', { skip: NO_YAML }, () => {
  const file = '# Labels\na: &x One\nb: *x\nc: !!str 12\nd: &z | # note\n  Two\n  three\n\n# End\ne: [Four, true]\nf: ~\n';
  const changes = [['a:', '"a":'], ['# Labels', '# Texts'], ['# End\n', ''], ['&z', '&y'], ['&z ', ''],
    ['*x', '"*x"'], ['!!str ', ''], ['# note', '# other'], [' # note', ''], ['three\n\n', 'three\n'],
    ['[Four, true]', '[ Four, true]'], ['[Four, true]', '[Four, True]'], ['f: ~', 'f: null'],
    ['One\n', 'One \n'], ['One\n', 'One # new\n'], ['c: ', 'c:  '], ['f: ~\n', 'f: ~']];
  for (const [from, to] of changes) {
    assert.ok(file.includes(from), from);
    assert.notEqual(yamlLayout(file.replace(from, to)), yamlLayout(file), `${from} to ${to}`);
  }
  assert.equal(yamlLayout(file.replace('Two\n  three', 'Deux\n  et\n  trois')), yamlLayout(file));
});

test('text formats: yaml says what is wrong with a file, with the line', { skip: NO_YAML }, () => {
  for (const [text, problem] of [
    ['a: One\nb: c: d\n', 'line 2 is no valid YAML: Nested mappings are not allowed in compact mappings'],
    ['a: One\n\n"a": Two\n', 'line 3 repeats the key "a"'],
    ['1: One\n"1": Two\n', 'line 2 repeats the key "1"'],
    ['a: One\n---\nb: Two\n', 'line 2 starts a second document'],
    ['a: One\nb: !mine Two\n', 'line 2 has the tag !mine, which the proof does not read'],
    ['a: One\nb: !mine {c: Two}\n', 'line 2 has the tag !mine, which the proof does not read'],
    ['%TAG ! tag:example.com,2026:\n---\na: !mine One\n', 'line 3 has the tag !mine, which the proof does not read'],
    ['a: !!binary aGk=\n', 'line 1 has the tag !!binary, which the proof does not read'],
    ['# Labels\n- One\n', 'its top value, on line 2, is no mapping'],
    ['One\n', 'its top value, on line 1, is no mapping'],
    ['', 'its top value, on line 1, is no mapping'],
    ['a: One\n? [b]\n: Two\n', 'line 2 has a key that is a list or a mapping'],
    ['a: One\nb: *x\n', 'line 2 has the alias *x with no anchor before it'],
    ['a: One\nb: &x [*x]\n', 'line 2 has the alias *x with no anchor before it'],
  ]) assert.equal(yamlProblem(text), problem, text);
});

test('text formats: yaml reads a hostile file fast, with no crash and no changed prototype', { skip: NO_YAML }, () => {
  const { value } = FORMATS.get('yaml').parse('__proto__: { polluted: One }\nconstructor: Two\n', load);
  assert.deepEqual(Object.keys(value), ['__proto__', 'constructor']);
  assert.equal({}.polluted, undefined);
  const started = Date.now();
  // Ten aliases of ten aliases, nine times: 10^9 values.
  const grown = Array.from({ length: 9 }, (_, at) =>
    `a${at + 1}: &a${at + 1} [${Array(10).fill(`*a${at}`).join(', ')}]\n`).join('');
  assert.equal(yamlProblem(`a0: &a0 One\n${grown}`),
    'line 5 has an alias, and the aliases repeat more than 10000 values');
  assert.match(yamlProblem(`a: ${'['.repeat(100000)}`), /^line 1 /);
  assert.match(yamlProblem(`a:\n  ${'- '.repeat(100000)}One\n`), /^line 2 nests too deeply$/);
  assert.equal(yamlValue(`a: ${'x'.repeat(1000000)}\n`).a.length, 1000000);
  assert.equal(yamlLayout(`a: x${' '.repeat(1000000)}y\n`), yamlLayout('a: One\n'));
  const keys = Array.from({ length: 25000 }, (_, at) => `k${at}: &a${at} One\nl${at}: *a${at}\n`);
  assert.match(yamlProblem(keys.join('')), /^line 20002 has an alias, and the aliases repeat/);
  assert.equal(Object.keys(yamlValue(keys.join('').replaceAll('*', ''))).length, 50000);
  assert.ok(Date.now() - started < 20000, `${Date.now() - started} ms`);
});

test('text formats: yaml shows a number, and a word that YAML 1.1 reads as another type', { skip: NO_YAML }, () => {
  // Catches: a value that a program reads as another number or type, passed as a reword.
  for (const [before, after] of [['10', '010'], ['1.10', '1.1'], ['16', '0x10'], ['!!int 16', '!!int 0x10'], ['"No"', 'No'],
    ['No', '"No"'], ['Noon', '12:30'], ['Yes', 'On'], ['May', '2026-05-01'], ['One', '1_000']]) {
    assert.notEqual(yamlLayout(`a: ${after}\n`), yamlLayout(`a: ${before}\n`), `${before} to ${after}`);
  }
  for (const after of ['"No"', "'12:30'", '!!str No', '|\n  No', 'No way']) {
    const tag = after.startsWith('!!str ') ? '!!str ' : '';
    assert.equal(yamlLayout(`a: ${after}\n`), yamlLayout(`a: ${tag}One\n`), after);
  }
});

test('text formats: yaml refuses a line break that programs read in two ways, and a file over 1 MiB', { skip: NO_YAML }, () => {
  // Catches: an entry that hides in a block text, since only some programs end the line there.
  for (const mark of ['\r', '\u0085', '\u2028', '\u2029']) {
    assert.equal(yamlProblem(`a: |\n  One${mark}b: Two\n`),
      'line 2 has a line break other than LF or CRLF');
    assert.equal(yamlProblem(`a: One\r\n# note${mark}b: "Two\n`),
      'line 2 has a line break other than LF or CRLF');
  }
  const most = 1024 * 1024;
  assert.equal(yamlProblem(`a: ${'x'.repeat(most - 3)}`), undefined);
  assert.equal(yamlProblem(`a: ${'x'.repeat(most - 2)}`), 'it is larger than 1 MiB');
  assert.equal(yamlProblem(`a: ${'é'.repeat(most / 2)}`), 'it is larger than 1 MiB');
});

// textProof returns { found, stopped, left } of the proof of the kind for a change of the YAML
// file locales/en.yml from before to after, beside locales/de.yml with de, by a pattern that
// names yaml. where is what the proof takes as parsers.
let checkouts = 0;
function textProof(before, after, { de = before, where = { dir: PARSERS, grammars: PARSERS } } = {}) {
  const dir = path.join(tmp, `checkout-${++checkouts}`);
  const env = { PATH: process.env.PATH, HOME: tmp, LC_ALL: 'C' };
  bindHome(env, null);
  const git = (...args) => childProcess.execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c',
    'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args],
  { env, encoding: 'utf8' }).trim();
  const commit = (files) => {
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.writeFileSync(path.join(dir, name), text);
    }
    git('add', '-A');
    git('commit', '-q', '-m', 'change');
    return git('rev-parse', 'HEAD');
  };
  fs.mkdirSync(dir);
  git('init', '-q');
  const base = commit({ 'locales/en.yml': before, 'locales/de.yml': de });
  commit({ 'locales/en.yml': after });
  const lists = proof.trackLists({ extensions: () => ({}), plugin: CORE });
  const kind = 'a text that the product shows';
  const data = lists.kindData[kind];
  return proof.prove({ cwd: dir, env, base, kind, parsers: where, lists: { ...lists,
    kindData: { ...lists.kindData, [kind]: { ...data,
      files: [...data.files, { pattern: '**/<lang>.yml', format: 'yaml' }] } } } });
}

test('text formats: a proof with a pattern that names yaml takes a reword alone', { skip: NO_YAML }, () => {
  const file = '# Labels\nsave: Save\nhello: "Hello {{name}}"\ncount: 3\nmenu:\n  open: Open\n';
  assert.deepEqual(textProof(file, file.replace('Save', '|\n  Save\n  it')).findings, []);
  for (const [from, to, finding] of [
    ['save:', 'store:', /^Restore the keys of "locales\/en\.yml" to those of the start commit\./],
    ['count: 3\n', '', /^Restore the keys of /],
    ['count: 3\n', 'count: 3\nnew: One\n', /^Restore the keys of /],
    ['count: 3', 'count: "3"', /^Restore the type of the entry "count" in "locales\/en\.yml"\./],
    ['count: 3', 'count: 4', /^Take the change to "count" out of "locales\/en\.yml": it is no text\./],
    ['count: 3', 'count: 03', /^Take "locales\/en\.yml" out of .*: it changes more than the texts\./],
    ['{{name}}', '{{user}}', /^Restore the placeholders of "hello" in "locales\/en\.yml"\./],
    ['save: Save', 'save: No', /^Take "locales\/en\.yml" out of .*: it changes more than the texts\./],
    ['# Labels', '# Texts', /^Take "locales\/en\.yml" out of .*: it changes more than the texts\./],
    ['menu:\n', 'menu: !mine\n', /^Write "locales\/en\.yml" as a YAML mapping at both commits\.\n.*At HEAD, line 5 has the tag !mine, which the proof does not read\./],
  ]) {
    const { findings } = textProof(file, file.replace(from, to));
    assert.equal(findings.length, 1, to);
    assert.match(findings[0], finding);
  }
  assert.match(textProof(file, file.replace('Save', 'Store'), { de: 'menu:\n  open: Offnen\n' })
    .findings[0], /^Add the entry "save" to "locales\/de\.yml", or take its change out\./);
});

test('text formats: a YAML file with no package yaml has the finding of a missing parser', () => {
  const dir = path.join(tmp, 'no-packages');
  const where = { dir, grammars: dir };
  for (const [parsers, cause] of [[where, `The folder ${dir} has no yaml`],
    [{}, 'The inputs.json of the harness home has no qory.parsers_path']]) {
    const { findings, stopped, left } = textProof('a: One\n', 'a: Two\n', { where: parsers });
    assert.deepEqual(findings, ['Propose the standard track: the parsers are not installed.\n' +
      `${cause}, which the proof of "locales/en.yml" needs.`]);
    assert.deepEqual(stopped, ['a tool that the check needs is not installed on the machine']);
    assert.deepEqual(left, []);
  }
  // A check before the push step leaves the file to that step.
  const later = textProof('a: One\n', 'a: Two\n', { where: { ...where, leave: true } });
  assert.deepEqual([later.findings, later.left],
    [[], [`The parsers in ${dir} are not installed here`]]);
});

// formatHome returns { plugin, trusted }: the plugin folder of a home whose modules are core
// and, for each key of byModule, a module with each file of its value in its folder
// text-formats, and core's trusted list with the hash of each such folder.
let homes = 0;
function formatHome(byModule) {
  const modules = path.join(tmp, `format-home-${++homes}`, 'modules');
  fs.mkdirSync(path.join(modules, 'core'), { recursive: true });
  fs.writeFileSync(path.join(modules, 'core', 'qory-module.yaml'), 'name: core\n');
  for (const [name, files] of Object.entries(byModule)) {
    fs.mkdirSync(path.join(modules, name, 'text-formats'), { recursive: true });
    for (const [file, text] of Object.entries(files)) {
      fs.writeFileSync(path.join(modules, name, 'text-formats', file), text);
    }
  }
  return { plugin: path.join(modules, 'core'), trusted: [...readTrusted(),
    ...Object.keys(byModule).map((name) => treeHash(path.join(modules, name, 'text-formats')))] };
}

const LINES = `module.exports = { id: 'lines', form: 'a file of lines',
  parse: (text) => ({ value: Object.fromEntries(text.split('\\n').filter(Boolean)
    .map((line) => line.split('|'))) }),
  layout: (text) => text.replace(/\\|.*$/gm, '|') };
`;

test('text formats: a module adds a format with one file, only when core trusts it', () => {
  const { plugin, trusted } = formatHome({ extra: { 'lines.cjs': LINES } });
  const got = formats(plugin, trusted);
  assert.deepEqual([...got.keys()], ['lines']);
  assert.deepEqual(plain(got.get('lines').parse('save|Save\n').value), { save: 'Save' });
  assert.deepEqual([...formats(plugin).keys()], []);
});

test('text formats: two formats with one id are a fault', () => {
  const faults = [
    [{ one: { 'lines.cjs': LINES }, two: { 'more.cjs': LINES } },
      /^Remove text-formats\/more\.cjs from the module two, or text-formats\/lines\.cjs from the module one\.$/,
      'Both formats have the id "lines".'],
  ];
  for (const [byModule, fix, why] of faults) {
    const { plugin, trusted } = formatHome(byModule);
    assert.throws(() => formats(plugin, trusted), (error) => {
      assert.match(error.message, fix);
      assert.deepEqual(error.more, [why]);
      return true;
    });
  }
});

test('text formats: a pattern of short-path.json with a format that no module has is a fault', () => {
  const copy = path.join(tmp, 'skill-format');
  fs.cpSync(SKILL, copy, { recursive: true });
  const file = path.join(copy, 'short-path.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const files = data.kind_data['a text that the product shows'].files;
  const reload = () => {
    for (const name of Object.keys(require.cache)) {
      if (name.startsWith(copy)) delete require.cache[name];
    }
    return require(path.join(copy, 'workflow-checks.cjs'))(LIBRARY).proof
      .trackLists({ extensions: () => ({}), plugin: CORE });
  };
  files.push({ pattern: '**/<lang>.yml', format: 'toml' });
  fs.writeFileSync(file, JSON.stringify(data));
  const lists = reload();
  // The library of the copy, as workflow-checks.cjs builds it.
  const lib = { ...LIBRARY, ...require(path.join(copy, 'lib/documents.cjs'))(LIBRARY) };
  Object.assign(lib, require(path.join(copy, 'lib/extensions.cjs'))(lib));
  Object.assign(lib, require(path.join(copy, 'lib/short-path.cjs'))(lib));
  const { productTextProof } = require(path.join(copy, 'lib/proof-text.cjs'))(lib);
  // Catches: a crash where the check exits 3 with the fix.
  assert.throws(() => productTextProof({ lists, paths: [], net: [] }, [], {}), (error) => {
    assert.ok(error instanceof LIBRARY.Missing);
    assert.equal(error.message, 'Fix short-path.json: name a format that a module of the harness has.');
    assert.deepEqual(error.more, [`${file} has the format "toml" in the entry "a text that the ` +
      'product shows".']);
    return true;
  });
  files[files.length - 1] = { pattern: '**/<lang>.yml' };
  fs.writeFileSync(file, JSON.stringify(data));
  assert.throws(reload, /has an object that is no \{ "pattern", "format" \} with the id of a format/);
});
