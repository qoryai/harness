// Tests of the text formats of translation files (lib/text-formats.cjs and the formats in the
// folder text-formats of software-factory): for each format, a reworded text keeps the keys and
// the layout, a changed key or layout shows, and a file of another form is a problem; and the
// loader takes a format of a trusted module and refuses a format of another shape or a second
// format with one id. scripts/check.sh runs them.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const MODULES = path.join(__dirname, '../modules');
const { LIBRARY, readTrusted, treeHash } = require(path.join(MODULES,
  'core/skills/running-a-workflow/lib/registry.cjs'));
const SKILL = path.join(MODULES, 'software-factory/skills/running-a-software-workflow');
const { formats } = require(path.join(SKILL, 'lib/text-formats.cjs'))(LIBRARY);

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
};

// plain returns value with each object of no prototype as a plain object, to compare.
const plain = (value) => JSON.parse(JSON.stringify(value));

test('text formats: software-factory ships json, gettext, properties and android-xml', () => {
  assert.deepEqual([...FORMATS.keys()].sort(), Object.keys(CASES).sort());
});

for (const [id, one] of Object.entries(CASES)) {
  test(`text formats: ${id} reads the entries, and a reworded text keeps the keys and the layout`, () => {
    const format = FORMATS.get(id);
    assert.deepEqual(plain(format.parse(one.file).value), one.value);
    const reworded = format.parse(one.reworded).value;
    assert.deepEqual(Object.keys(reworded), Object.keys(one.value));
    assert.notDeepEqual(plain(reworded), one.value);
    assert.equal(format.layout(one.reworded), format.layout(one.file));
  });

  test(`text formats: ${id} shows a renamed key, other white space and a file of another form`, () => {
    const format = FORMATS.get(id);
    assert.notDeepEqual(Object.keys(format.parse(one.renamed).value), Object.keys(one.value));
    assert.notEqual(format.layout(one.spaced), format.layout(one.file));
    assert.match(format.parse(one.broken).problem, /\S/);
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

test('text formats: a format of another shape, or two formats with one id, is a fault', () => {
  const faults = [
    [{ one: { 'bad.cjs': 'module.exports = { id: "lines", form: "x" };\n' } },
      /^Fix text-formats\/bad\.cjs of the module one: export id, form, parse and layout\.$/,
      'parse is no function.'],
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
  const load = () => {
    for (const name of Object.keys(require.cache)) {
      if (name.startsWith(copy)) delete require.cache[name];
    }
    return require(path.join(copy, 'workflow-checks.cjs'))(LIBRARY).proof
      .trackLists({ extensions: () => ({}), plugin: CORE });
  };
  files.push({ pattern: '**/<lang>.yml', format: 'yaml' });
  fs.writeFileSync(file, JSON.stringify(data));
  const lists = load();
  // The library of the copy, as workflow-checks.cjs builds it.
  const lib = { ...LIBRARY, ...require(path.join(copy, 'lib/documents.cjs'))(LIBRARY) };
  Object.assign(lib, require(path.join(copy, 'lib/extensions.cjs'))(lib));
  Object.assign(lib, require(path.join(copy, 'lib/short-path.cjs'))(lib));
  const { productTextProof } = require(path.join(copy, 'lib/proof-text.cjs'))(lib);
  // Catches: a crash where the check exits 3 with the fix.
  assert.throws(() => productTextProof({ lists, paths: [], net: [] }, [], {}), (error) => {
    assert.ok(error instanceof LIBRARY.Missing);
    assert.equal(error.message, 'Fix short-path.json: name a format that a module of the harness has.');
    assert.deepEqual(error.more, [`${file} has the format "yaml" in the entry "a text that the ` +
      'product shows".']);
    return true;
  });
  files[files.length - 1] = { pattern: '**/<lang>.yml' };
  fs.writeFileSync(file, JSON.stringify(data));
  assert.throws(load, /has an object that is no \{ "pattern", "format" \} with the id of a format/);
});
