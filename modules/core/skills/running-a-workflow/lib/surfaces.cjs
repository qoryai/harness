// The surface rules of the modules of a composed harness. A module may ship surface-rules.json
// at the top of its folder in <home>/modules, in the form of
// schemas/surface-rules.schema.json: rows that each map a glob to a surface, the part of the
// product that a file of a change reaches, such as browser-screens. A rule says only what a
// file reaches. A file that no rule matches is unknown. One module of the harness may have
// demo_surface in the file: the surface that the demo scripts of Build run on. It counts only
// when the hash of the module's folder is in core's trusted-checks.json.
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

// readFiles returns { module, folder, file, data } for each folder in <home>/modules whose name
// is a module name and that has RULES_FILE, in the order of the names, where home is the
// harness home of plugin as pluginHome finds it. The home comes only from the path that
// started the script, never from QORY_HARNESS_HOME, so that the files are those of the
// harness that runs. With no home, it throws a Missing whose fix is to run verb in a session
// that qory launched. A file that is no regular file, has more than MAX_RULES_BYTES, is no JSON
// or breaks the schema is a Missing: the module is at fault, not the change.
function readFiles(plugin, verb) {
  const home = pluginHome(plugin);
  if (!home) {
    throw new Missing(`Run ${verb} in a session that qory launched: this checks.cjs is in no ` +
      'harness home.');
  }
  const loaded = schema.load(SCHEMAS, 'surface-rules');
  const files = [];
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
    files.push({ module, folder, file, data });
  }
  return { home, files };
}

// readRules returns { module, rows, screens } for each file of readFiles that has rules, in the
// order of the names. Each row is { glob, surface, pattern }, in the order of the file. screens
// lists the surfaces under screens in the file, in that order, and is empty when the file has
// none. A surface is a screen when the screens of any module list it.
function readRules(plugin) {
  return readFiles(plugin, 'surfaces').files.filter(({ data }) => data.rules)
    .map(({ module, data }) => ({ module, rows: data.rules.map((row) => ({
      glob: row.glob, surface: row.surface, pattern: compileGlob(row.glob) })),
    screens: data.screens ? [...data.screens] : [] }));
}

// readDemoSurface returns the demo surface of the composed harness, the demo_surface of the one
// file of readFiles that has it, as { module, surface, skill, address, scriptSchema, replay,
// references }, with scriptSchema and replay as absolute paths, and references
// { scriptSchema, replay } as the file has them, or null when no file has one. trusted is the
// list of hashes, by default core's. A file counts only when treeHash of lib/registry.cjs of its
// module's folder is in trusted, so the demo surface of a module of the workspace counts for
// nothing. replay is the file that moduleFiles of lib/registry.cjs lists in the folder replay
// of its module, with trusted: the program that runs is the stack's own. verb is the verb of
// the line for a call with no home.
// Two files with demo_surface, a reference that is no regular file, a replay in no trusted
// folder, a skill with no SKILL.md in the module, and a pattern that is no regular expression
// throw a Missing.
function readDemoSurface(plugin, verb, trusted) {
  const { home, files } = readFiles(plugin, verb);
  // registry.cjs requires this file, so it is required here, once both are loaded.
  const registry = require('./registry.cjs');
  const list = trusted || registry.readTrusted();
  const hashed = (folder) => {
    try {
      return list.includes(registry.treeHash(folder));
    } catch {
      return false;
    }
  };
  const held = files.filter(({ data, folder }) => data.demo_surface && hashed(folder));
  if (!held.length) return null;
  if (held.length > 1) {
    throw new Missing('Keep demo_surface in the surface rules of one module, then compose the ' +
      'harness with qory again.', [`The modules ${held.map((one) => one.module).join(' and ')} ` +
      'each have one, and a demo scenario names no surface.']);
  }
  const [{ module, folder, file, data }] = held;
  const demo = data.demo_surface;
  const fault = (line) => new Missing(FIX, [`${file} has a demo_surface whose ${line}.`]);
  const regular = (reference) => {
    const full = path.join(home, 'modules', reference);
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      stat = null;
    }
    if (!stat || !stat.isFile()) throw fault(`reference ${reference} is no regular file`);
    return full;
  };
  const scriptSchema = regular(demo.script_schema);
  const [owner, , program] = demo.replay.split('/');
  const trustedReplay = registry.moduleFiles(plugin, 'replay', list)
    .find((one) => one.module === owner && `${one.name}.cjs` === program);
  if (!trustedReplay) {
    throw fault(`replay ${demo.replay} is no file of a folder replay that the harness trusts`);
  }
  if (!fs.existsSync(path.join(folder, 'skills', demo.skill, 'SKILL.md'))) {
    throw fault(`skill ${demo.skill} has no SKILL.md in the module ${module}`);
  }
  if (demo.address.kind === 'pattern') {
    try {
      new RegExp(demo.address.pattern, 'u');
    } catch {
      throw fault('address pattern is no regular expression');
    }
  }
  return { module, surface: demo.surface, skill: demo.skill, address: { ...demo.address },
    scriptSchema, replay: trustedReplay.file,
    references: { scriptSchema: demo.script_schema, replay: demo.replay } };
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

module.exports = { readDemoSurface, readRules, reach };
