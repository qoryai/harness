// The surface rules of the modules of a composed harness. A module may ship surface-rules.json
// at the top of its folder in <home>/modules, in the form of
// schemas/surface-rules.schema.json: rows that each map a glob to a surface, the part of the
// product that a file of a change reaches, such as browser-screens. A rule says only what a
// file reaches. A file that no rule matches is unknown.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { Missing, NAME } = require('./base.cjs');
const { compileGlob } = require('./globs.cjs');
const { foldersIn } = require('./module-folders.cjs');
const { pluginHome } = require('./plugin.cjs');
const schema = require('./schema.cjs');

const RULES_FILE = 'surface-rules.json';
const SCHEMAS = path.join(__dirname, '..', 'schemas');

// A file of surface rules above this size is a fault of its module.
const MAX_RULES_BYTES = 64 * 1024;

const FIX = 'Fix the surface rules of a module, then compose the harness with qory again.';

// readRules returns { module, rows, screens } for each folder in <home>/modules whose name is a
// module name and that has RULES_FILE, in the order of the names, where home is the harness home
// of plugin as pluginHome finds it. Each row is { glob, surface, pattern }, in the order of the
// file. screens lists the surfaces under screens in the file, in that order, and is empty when
// the file has none. A surface is a screen when the screens of any module list it. The home
// comes only from the path that started the script, never from QORY_HARNESS_HOME, so that the
// rules are those of the harness that runs. With no home, it throws a Missing whose fix is to
// run surfaces in a session that qory launched. A file that is no regular file, has more than
// MAX_RULES_BYTES, is no JSON or breaks the schema is a Missing: the module is at fault, not
// the change.
function readRules(plugin) {
  const home = pluginHome(plugin);
  if (!home) {
    throw new Missing('Run surfaces in a session that qory launched: this checks.cjs is in no ' +
      'harness home.');
  }
  const loaded = schema.load(SCHEMAS, 'surface-rules');
  const rules = [];
  for (const { name: module, folder } of foldersIn(path.join(home, 'modules'))
    .filter(({ name }) => NAME.test(name))) {
    const file = path.join(folder, RULES_FILE);
    // O_NONBLOCK keeps the open of a named pipe from waiting for a writer.
    let fd;
    try {
      fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
    } catch (error) {
      if (error && error.code === 'ENOENT') continue;
      throw new Missing(FIX, [`${file} cannot be read: ${error && error.code}.`]);
    }
    let text;
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.size > MAX_RULES_BYTES) {
        throw new Missing(FIX, [`${file} is no regular file of at most ${MAX_RULES_BYTES} bytes.`]);
      }
      // The read stops at the size of fstat, so a file that grows after it adds nothing.
      const buffer = Buffer.alloc(stat.size);
      text = buffer.toString('utf8', 0, fs.readSync(fd, buffer, 0, buffer.length, 0));
    } catch (error) {
      if (error instanceof Missing) throw error;
      throw new Missing(FIX, [`${file} cannot be read: ${error && error.code}.`]);
    } finally {
      fs.closeSync(fd);
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Missing(FIX, [`${file} cannot be read as JSON.`]);
    }
    const found = schema.errors(loaded, data, RULES_FILE);
    if (found.length) {
      throw new Missing(FIX, [`${file} breaks its schema:`, ...found[0].split('\n')]);
    }
    rules.push({ module, rows: data.rules.map((row) => ({
      glob: row.glob, surface: row.surface, pattern: compileGlob(row.glob) })),
    screens: data.screens ? [...data.screens] : [] });
  }
  return rules;
}

// reach returns { reached, unknown } for the paths of a change. For each module, the first of
// its rows whose glob matches a path sets the surface that the path reaches by that module's
// rules, and a path that the rules of two modules match reaches the surface of each. reached
// lists { surface, module, files } in the order of the first path of each; unknown lists each
// path that no row matches, in the order of paths.
function reach(rules, paths) {
  const reached = [];
  const unknown = [];
  for (const one of paths) {
    let matched = false;
    for (const { module, rows } of rules) {
      const row = rows.find((each) => each.pattern.matches(one));
      if (!row) continue;
      matched = true;
      let entry = reached.find((each) => each.surface === row.surface && each.module === module);
      if (!entry) {
        entry = { surface: row.surface, module, files: [] };
        reached.push(entry);
      }
      entry.files.push(one);
    }
    if (!matched) unknown.push(one);
  }
  return { reached, unknown };
}

module.exports = { readRules, reach };
