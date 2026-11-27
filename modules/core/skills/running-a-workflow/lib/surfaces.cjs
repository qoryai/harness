// The surface rules of the modules of a composed harness. A module may ship surface-rules.json
// at the top of its folder, as lib/module-folders.cjs finds it, in the form of
// schemas/surface-rules.schema.json: rows that each map a glob to a surface, the part of the
// product that a file of a change reaches, such as browser-screens. A rule says only what a
// file reaches. A file that no rule matches is unknown.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { Missing, NAME } = require('./base.cjs');
const { compileGlob } = require('./globs.cjs');
const { moduleFolders, moduleHome } = require('./module-folders.cjs');
const schema = require('./schema.cjs');

const RULES_FILE = 'surface-rules.json';
const SCHEMAS = path.join(__dirname, '..', 'schemas');

// A file of surface rules above this size is a fault of its module.
const MAX_RULES_BYTES = 64 * 1024;

const FIX = 'Fix the surface rules of a module, then compose the harness with qory again.';

// readRules returns { module, rows } for each module folder that moduleFolders finds for plugin
// and env, whose name is a module name and that has RULES_FILE, in the order of the names. Each
// row is { glob, surface, pattern }, in the order of the file. With no place to find modules,
// a plugin folder that is not under modules/ and no QORY_HARNESS_HOME, it throws a Missing
// whose fix is to run verb, the words of the command, in a session that qory launched. A file
// that is no regular file, has more than MAX_RULES_BYTES, is no JSON or breaks the schema is a
// Missing: the module is at fault, not the change.
function readRules(plugin, env, verb) {
  if (!moduleHome(plugin, env)) {
    throw new Missing(`Run ${verb} in a session that qory launched: QORY_HARNESS_HOME is not ` +
      'set.');
  }
  const loaded = schema.load(SCHEMAS, 'surface-rules');
  const rules = [];
  for (const { name: module, folder } of moduleFolders(plugin, env)
    .filter(({ name }) => NAME.test(name))) {
    const file = path.join(folder, RULES_FILE);
    let stat;
    try {
      stat = fs.statSync(file);
    } catch (error) {
      if (error && error.code === 'ENOENT') continue;
      throw new Missing(FIX, [`${file} cannot be read: ${error && error.code}.`]);
    }
    if (!stat.isFile() || stat.size > MAX_RULES_BYTES) {
      throw new Missing(FIX, [`${file} is no regular file of at most ${MAX_RULES_BYTES} bytes.`]);
    }
    let data;
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      throw new Missing(FIX, [`${file} cannot be read as JSON.`]);
    }
    const found = schema.errors(loaded, data, RULES_FILE);
    if (found.length) {
      throw new Missing(FIX, [`${file} breaks its schema: ${found[0].split('\n')[0]}`]);
    }
    rules.push({ module, rows: data.rules.map((row) => ({
      glob: row.glob, surface: row.surface, pattern: compileGlob(row.glob) })) });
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

module.exports = { RULES_FILE, readRules, reach };
