// The parser plugins of the proofs of the kinds "a comment", "a text value in a code file" and
// "a look-only change", and the comparison of the two dumps of a changed file. A plugin is a
// .cjs file of the folder parsers of a module of the harness, which moduleFiles of core lists
// only when core's trusted-checks.json has the hash of the folder: a plugin is code that judges a
// change, so only the stack's modules add one, and a module of the repository adds none. The
// file exports:
// - id: lower-case letters, digits and hyphens;
// - extensions: an object from a file extension, such as ".ts", to the variant of the language
//   that the dump gets, such as tsx;
// - modes: the modes that it dumps, of comment, text and look;
// - needs, one of:
//   - { packages: { <variant>: [<package>] } }, the packages of qory.parsers_path that the dump
//     loads;
//   - { grammars: [<package>] }, those packages for a plugin that dumps each language of
//     grammars.json (below);
//   - { program: { command, version, versionArgs } }, the interpreter that the dump runs:
//     command is an absolute path or a name whose first file on the PATH of the proof counts,
//     and the machine needs version, major.minor, or later, as command prints it with
//     versionArgs. The real path of that file, and each folder above it, belong to root, and
//     no group or other user can write them;
// - kindData: an object from a kind to the keys of its entry in kind_data of short-path.json that
//   the plugin claims, such as the call table javascript of "a text value in a code file";
// - validate(kind, key, value, helpers): why the value of a key that it claims is in no form
//   that it reads, or null;
// - dump: with packages, async dump({ text, source, variant, mode, data, load, fail, helpers }),
//   which lib/parse-dump.cjs runs in a new empty folder with an empty environment, so that the
//   parse of a file of the repository never sees its node_modules, and which returns the lines
//   of the dump. load takes the name of a package, or the path of a file in one. With grammars,
//   variant is the language, and data.grammar has file, the path of its .wasm file, and
//   comment_types. With a program, dump({ bytes, mode, data, run, version, helpers }), which runs
//   the interpreter with run(args, { input, files }) and returns { dump } or { problem, closes,
//   note }: run makes an empty folder with files, args(folder) gives the arguments, and the run
//   has an empty environment.
// helpers are those of lib/parser-helpers.cjs, with callTableForm in validate. Two dumps that
// are the same show that the two commits differ in what the mode allows alone: comments, text
// values or look values. Each run stops after its time and after 16 MiB of output, and a file
// of more than 1 MiB fails. The packages of qory's agent image are
//
//   typescript 5.9.3, libpg-query 18.2.4 (WASM), parse5 8.1.1, postcss 8.5.33, postcss-scss 4.0.9,
//   web-tree-sitter 0.27.3
//
// The folder of the packages is qory.parsers_path of inputs.json of the harness home, and that of
// the grammars is qory.code_grammars. Its grammars.json maps each language to { file, extensions,
// comment_types }: its .wasm file in the folder, its extensions, and the types of the nodes of a
// comment. A plugin with needs.grammars claims no extension: it gets a file in a mode that no
// plugin with its extension has. The caller of a proof may pass other folders, and the tests do;
// no variable and no flag does.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const helpers = require('./parser-helpers.cjs');
const { callTableForm } = require('./display-positions.cjs');
const runLists = require('./run-lists.cjs');

const FOLDER = 'parsers';
const GRAMMARS = 'grammars.json';
// The names in grammars.json: a .wasm file of the folder itself, and an extension.
const WASM = /^[A-Za-z0-9_][\w.-]*\.wasm$/;
const EXTENSION = /^\.[a-z0-9]+$/;
const VERSION = /^(\d+)\.(\d+)$/;
// The plugin of a file that a pattern of token_files of the kind "a look-only change" matches.
const TOKENS = 'tokens';
const TEXT = 'a text value in a code file';
const LOOK = 'a look-only change';
// The time that one dump of a plugin with packages may take, and one run of an interpreter, in
// milliseconds.
const DUMP_MS = 30000;
const LIMIT_MS = 10000;
const MAX_OUTPUT = 16 * 1024 * 1024;
const MAX_FILE = 1024 * 1024;
const SCRIPT = path.join(__dirname, 'parse-dump.cjs');
// The plugins of each list of files that moduleFiles returns.
const LOADED = new Map();

// spawn runs program with args and input in folder, with an empty environment but PATH, and
// returns { out, err, status } as latin1 text, or { problem } for a run that did not finish or
// wrote too much. A missing program throws.
function spawn(Missing, program, args, input, folder, limit = LIMIT_MS) {
  const ran = childProcess.spawnSync(program, args, {
    input, cwd: folder, env: { PATH: '/nonexistent', LC_ALL: 'C' }, timeout: limit,
    killSignal: 'SIGKILL', maxBuffer: MAX_OUTPUT, encoding: 'buffer',
  });
  if (ran.error) {
    if (ran.error.code === 'ENOENT') {
      throw new Missing(`Run the proof where ${program} exists.`,
        [`${program} is the interpreter that the proof runs, and it is missing.`]);
    }
    return { problem: ran.error.code === 'ETIMEDOUT'
      ? `${path.basename(program)} did not finish the parse within ${limit / 1000} s`
      : ran.error.code === 'ENOBUFS' ? `${path.basename(program)} wrote more than 16 MiB`
        : `${path.basename(program)} failed: ${ran.error.code || ran.error.message}` };
  }
  return { out: ran.stdout.toString('latin1'), err: ran.stderr.toString('latin1'),
    status: ran.status, signal: ran.signal };
}

// inFolder returns what work(folder) returns, for a new empty folder that it removes after.
function inFolder(work) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'qory-proof-'));
  try {
    return work(folder);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

// which returns the path of the program name in an absolute folder of the list PATH, or null.
// A relative folder, such as ".", would be a folder of the repository, so it is none.
function which(name, list) {
  for (const folder of (list || '').split(path.delimiter)) {
    if (!path.isAbsolute(folder)) continue;
    const file = path.join(folder, name);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return file;
    } catch {
      // Not in this folder.
    }
  }
  return null;
}

// rootOnly returns the real path of file when that file and each folder above it, up to /,
// belong to root and no group or other user can write them, or null: an agent can replace no
// such file.
function rootOnly(file) {
  let real;
  try {
    real = fs.realpathSync(file);
  } catch {
    return null;
  }
  for (let at = real; ; at = path.dirname(at)) {
    let stat;
    try {
      stat = fs.lstatSync(at);
    } catch {
      return null;
    }
    if (stat.uid !== 0 || (stat.mode & 0o022) !== 0) return null;
    if (at === path.dirname(at)) return real;
  }
}

// atLeast reports whether version, major.minor, is least or later.
function atLeast(version, least) {
  const [major, minor] = VERSION.exec(version).slice(1).map(Number);
  const [wantMajor, wantMinor] = VERSION.exec(least).slice(1).map(Number);
  return major > wantMajor || (major === wantMajor && minor >= wantMinor);
}

module.exports = (lib) => {
  const { Missing, moduleFiles, quote } = lib;
  const parentHelpers = Object.freeze({ ...helpers,
    callTableForm: (value) => callTableForm(value, lib) });

  // plugins returns the parser plugins of the composed modules of pluginFolder, by module and
  // then by name, each the exports of its file with module, the name of its module, and file,
  // its path. trusted is the list of hashes that moduleFiles takes, by default core's. Two
  // plugins that claim one id, extension or key of kind_data throw a Missing with the fix.
  function plugins(pluginFolder, trusted) {
    const files = moduleFiles(pluginFolder, FOLDER, trusted);
    const key = JSON.stringify(files);
    if (LOADED.has(key)) return LOADED.get(key);
    const list = [];
    const owners = new Map();
    for (const { module, name, file } of files) {
      const plugin = require(file);
      const claims = [`the id ${quote(plugin.id)}`,
        ...Object.keys(plugin.extensions).map((ext) => `the extension ${quote(ext)}`),
        ...Object.entries(plugin.kindData).flatMap(([kind, keys]) =>
          keys.map((one) => `the key ${quote(one)} of ${quote(kind)}`)),
        ...(plugin.needs.grammars ? [`the languages of ${GRAMMARS}`] : [])];
      for (const claim of claims) {
        const other = owners.get(claim);
        if (other) {
          throw new Missing(`Remove ${FOLDER}/${name}.cjs from the module ${module}, or ` +
            `${FOLDER}/${other.name}.cjs from the module ${other.module}.`,
          [`Both plugins claim ${claim}.`]);
        }
        owners.set(claim, { module, name });
      }
      list.push(Object.freeze({ ...plugin, module, file }));
    }
    const got = Object.freeze(list);
    LOADED.set(key, got);
    return got;
  }

  // kindDataWhy returns why entry, the entry of kind in kind_data, does not fit the plugins of
  // list, or null: each key of the entry is one of members or one that a plugin claims, each
  // key that a plugin claims is in the entry, and the plugin accepts its value. With no
  // plugins, as for checks that run with no harness home, no key is checked.
  function kindDataWhy(list, kind, entry, members) {
    const claimed = new Set([...members, ...list.flatMap((plugin) => plugin.kindData[kind] || [])]);
    const other = Object.keys(entry).find((key) => !claimed.has(key));
    if (list.length && other !== undefined) return `has the key ${quote(other)}`;
    for (const plugin of list) {
      for (const key of plugin.kindData[kind] || []) {
        if (!Object.hasOwn(entry, key)) return `has no ${key}`;
        const why = plugin.validate(kind, key, entry[key], parentHelpers);
        if (why) return `${key} ${why}`;
      }
    }
    return null;
  }

  // folders returns { dir, grammars }, the folders of the parser packages and of the grammars:
  // those of given, else qory.parsers_path and qory.code_grammars of inputs.json of the harness
  // home of env (lib/run-lists.cjs), each null when the file has none. An inputs.json that cannot
  // be read throws a Missing.
  function folders(env, given = {}) {
    const read = (name) => {
      const { value, problem } = runLists.member(env, name);
      if (problem) throw new Missing(problem[0], problem.slice(1));
      return typeof value === 'string' && path.isAbsolute(value) ? value : null;
    };
    return { dir: given.dir || read('parsers_path'),
      grammars: given.grammars || read('code_grammars') };
  }

  // lackOf returns { cause, here } for what, a package or a file that dir, the folder of the
  // member name of qory, lacks: cause is the words of the finding, and here those of a check that
  // leaves the file to the push step.
  const lackOf = (dir, name, what) => (dir === null
    ? { cause: `The inputs.json of the harness home has no qory.${name}`,
      here: 'The parsers are not installed here' }
    : { cause: `The folder ${dir} has no ${what}`,
      here: `The parsers in ${dir} are not installed here` });

  // grammarsOf returns { languages, lack } of the folder dir of the grammars, for the plugins of
  // list in mode: languages is a Map from an extension to { language, file, comment_types }, with
  // file an absolute path. When dir has no valid grammars.json, languages is empty and lack
  // is that of lackOf; both are empty when no plugin of list reads grammars in mode.
  function grammarsOf(list, mode, dir) {
    const languages = new Map();
    const none = { languages: new Map(), lack: lackOf(dir, 'code_grammars', `valid ${GRAMMARS}`) };
    if (!list.some((plugin) => plugin.needs.grammars && plugin.modes.includes(mode))) {
      return { languages, lack: null };
    }
    const texts = (value, form) => Array.isArray(value) && value.length > 0 &&
      value.every((one) => typeof one === 'string' && form.test(one));
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dir || '', GRAMMARS), 'utf8'));
      for (const [language, { file, extensions, comment_types }] of Object.entries(data)) {
        if (!WASM.test(file) || !texts(extensions, EXTENSION) || !texts(comment_types, /./) ||
          extensions.some((ext) => languages.has(ext))) return none;
        for (const ext of extensions) {
          languages.set(ext, { language, file: path.join(dir, file), comment_types });
        }
      }
    } catch {
      return none;
    }
    return { languages, lack: null };
  }

  // pluginFor returns { plugin, variant } of the plugin of list that dumps file in mode, or
  // null. tokens is true for a design-token file, by the patterns of token_files. A file whose
  // extension no plugin claims in mode goes to the plugin that reads grammars, with grammar, its
  // entry of languages, the Map of grammarsOf.
  function pluginFor(list, file, mode, tokens, languages = new Map()) {
    const ext = path.extname(file).toLowerCase();
    const able = list.filter((plugin) => plugin.modes.includes(mode));
    for (const plugin of able) {
      const variant = tokens ? (plugin.id === TOKENS ? TOKENS : null)
        : Object.hasOwn(plugin.extensions, ext) ? plugin.extensions[ext] : null;
      if (variant) return { plugin, variant };
    }
    const plugin = able.find((one) => one.needs.grammars);
    const grammar = languages.get(ext);
    return plugin && grammar ? { plugin, variant: grammar.language, grammar } : null;
  }

  // extensionsOf returns the sorted extensions of the plugins of list that have mode, with those
  // of languages, the Map of grammarsOf.
  const extensionsOf = (list, mode, languages = new Map()) => [...new Set([...languages.keys(),
    ...list.filter((plugin) => plugin.modes.includes(mode))
      .flatMap((plugin) => Object.keys(plugin.extensions))])].sort();

  // programOf returns { path, version } of the interpreter of plugin, with env the environment
  // of the proof, and path its real path; programs keeps each one for the proof. An interpreter
  // that is missing, that rootOnly refuses before it runs, or that is older than the plugin
  // needs throws a Missing, and the check exits 3.
  function programOf(plugin, env, programs) {
    if (programs.has(plugin.id)) return programs.get(plugin.id);
    const { command, version, versionArgs } = plugin.needs.program;
    const found = path.isAbsolute(command) ? command : which(command, env.PATH);
    if (!found || !fs.existsSync(found)) {
      throw new Missing(`Run the proof where ${command} exists.`,
        [`${command} is the interpreter that the proof runs, and it is missing.`]);
    }
    const real = rootOnly(found);
    if (!real) {
      throw new Missing(`Run the proof where only root can change ${command}.`,
        [`A user other than root can change ${found}.`]);
    }
    const ran = inFolder((folder) => childProcess.spawnSync(real, versionArgs, { cwd: folder,
      env: { PATH: '/nonexistent', LC_ALL: 'C' }, timeout: LIMIT_MS, killSignal: 'SIGKILL',
      encoding: 'utf8' }));
    const shown = ran.status === 0 ? String(ran.stdout).trim() : '';
    if (!VERSION.test(shown) || !atLeast(shown, version)) {
      throw new Missing(`Run the proof where ${command} ${version} or later exists.`,
        [`${command} is the interpreter that the proof runs, and it is ` +
          `${shown ? `version ${shown}` : 'of no version that it prints'}.`]);
    }
    const got = { path: real, version: shown };
    programs.set(plugin.id, got);
    return got;
  }

  // missing returns the lack, as lackOf returns it, of the machine to dump a file of variant with
  // plugin, and with grammar, as pluginFor returns it, or null. dir is the folder of the
  // packages, or null, env the environment of the proof, and programs keeps the interpreters that
  // the proof found. An interpreter that the machine lacks throws, as programOf does.
  function missing(plugin, variant, { dir, env, programs }, grammar) {
    if (plugin.needs.program) {
      programOf(plugin, env, programs);
      return null;
    }
    const names = plugin.needs.grammars || plugin.needs.packages[variant] || [];
    const lack = names.find((name) => dir === null ||
      !fs.existsSync(path.join(dir, name, 'package.json')));
    if (lack) return lackOf(dir, 'parsers_path', lack);
    return grammar && !fs.existsSync(grammar.file)
      ? lackOf(path.dirname(grammar.file), 'code_grammars', path.basename(grammar.file)) : null;
  }

  // dataOf returns the data that the dump of plugin gets in mode, from kindData, the kind_data
  // of the track: nothing for a comment, the entry of a look-only change for a look, and for a
  // text value the attributes, props and deny of its entry with the keys that plugin claims.
  function dataOf(plugin, mode, kindData) {
    if (mode === 'look') return kindData[LOOK];
    if (mode !== 'text') return {};
    const entry = kindData[TEXT];
    const data = { attributes: entry.attributes, props: entry.props, deny: entry.deny };
    for (const one of plugin.kindData[TEXT] || []) data[one] = entry[one];
    return data;
  }

  // packageDump returns a function from bytes to { dump } or { problem, deep }: the dump of a
  // plugin with packages in the folder dir, by its own run of lib/parse-dump.cjs for each blob.
  function packageDump({ plugin, variant, mode, data, dir }, limit) {
    return (bytes) => {
      const ran = inFolder((empty) => spawn(Missing, process.execPath, [SCRIPT, plugin.file,
        dir || '', variant, mode, JSON.stringify(data)], bytes, empty, limit(DUMP_MS)));
      if (ran.problem) return { problem: ran.problem };
      if (ran.status === 0) return { dump: ran.out };
      const line = ran.err.trim().split('\n')[0].slice(0, 100);
      const problem = ran.status === 2 ? line : `the parse failed: ${line || `exit ${ran.status}`}`;
      return { problem, deep: /nests deeper than/.test(line) };
    };
  }

  // programDump returns a function from bytes to what the dump of a plugin with a program
  // returns, with program the interpreter that missing found.
  function programDump({ plugin, mode, data, program }, limit) {
    const run = (args, { input, files = {} } = {}) => inFolder((folder) => {
      for (const [name, text] of Object.entries(files)) {
        fs.writeFileSync(path.join(folder, name), text, { mode: 0o600 });
      }
      return spawn(Missing, program.path, args(folder), input, folder, limit(LIMIT_MS));
    });
    return (bytes) => plugin.dump({ bytes, mode, data, run, version: program.version,
      helpers: parentHelpers });
  }

  // dumper returns a function from bytes to the dump of plugin, { dump } or { problem, closes,
  // deep, note }: plugin, variant and grammar are from pluginFor, mode is comment, text or look,
  // data is from dataOf, given is what missing takes, and deadline ends each run.
  function dumper({ plugin, variant, grammar, mode, data, given, deadline = Infinity }) {
    // Each run takes at most what is left of the budget of the proof.
    const limit = (most) => Math.max(1000, Math.min(most, deadline - Date.now()));
    const what = { plugin, variant, mode, data: grammar ? { ...data, grammar } : data,
      dir: given.dir };
    return plugin.needs.program
      ? programDump({ ...what, program: programOf(plugin, given.env, given.programs) }, limit)
      : packageDump(what, limit);
  }

  // change returns the problems of one changed file, as compare returns them, for what dumper
  // takes and before and after, the bytes at the two commits.
  function change({ before, after, ...what }) {
    const common = commonProblems(before, after);
    if (common) return common;
    const found = compare(before, after, dumper(what), what.mode);
    if (what.mode !== 'look') return found;
    for (const problem of found) {
      if (problem.fix !== 'code') continue;
      const unknown = classChange(problem.before, problem.after);
      if (unknown) problem.unknown = unknown;
    }
    return found;
  }

  // short returns text cut to 60 characters, for a line.
  const short = (text) => (text.length <= 60 ? text : `${text.slice(0, 57)}...`);

  // lineEndings returns the sorted kinds of line ending of bytes, as text.
  function lineEndings(bytes) {
    const text = bytes.toString('latin1');
    const kinds = [];
    if (text.includes('\r\n')) kinds.push('CRLF');
    if (/(?<!\r)\n/.test(text)) kinds.push('LF');
    if (/\r(?!\n)/.test(text)) kinds.push('CR');
    return kinds.sort().join('+') || 'none';
  }

  // difference returns { directive, before, after } for the first line where two dumps differ.
  function difference(one, two) {
    const la = one.split('\n');
    const lb = two.split('\n');
    const directives = (lines) => lines.map((line) => line.trim())
      .filter((line) => line.startsWith('DIRECTIVE'));
    const da = directives(la);
    const db = directives(lb);
    if (da.join('\n') !== db.join('\n')) {
      const at = da.findIndex((line, place) => line !== db[place]);
      const place = at < 0 ? da.length : at;
      return { directive: true, before: da[place] || '(none)', after: db[place] || '(none)' };
    }
    for (let at = 0; at < Math.min(la.length, lb.length); at += 1) {
      if (la[at] !== lb[at]) {
        const directive = la[at].trim().startsWith('DIRECTIVE') ||
          lb[at].trim().startsWith('DIRECTIVE');
        return { directive, before: la[at].trim(), after: lb[at].trim() };
      }
    }
    return { directive: false, before: '(the tree)', after: '(a tree of another length)' };
  }

  // commonProblems returns the problems of a pair of blobs that no dump can show, as a list of
  // { fix, cause }, or null for none: a file over MAX_FILE, other line endings, or a byte order
  // mark that one commit has and the other has not.
  function commonProblems(before, after) {
    if (before.length > MAX_FILE || after.length > MAX_FILE) {
      return [{ fix: 'cut', cause: 'The proof reads a file of at most 1 MiB.' }];
    }
    const endings = [lineEndings(before), lineEndings(after)];
    if (endings[0] !== endings[1]) {
      return [{ fix: 'line endings', cause: `The line endings are ${endings[0]} at the start ` +
        `commit and ${endings[1]} at HEAD.` }];
    }
    const bom = (bytes) => bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]));
    if (bom(before) !== bom(after)) {
      return [{ fix: 'byte order mark', cause: 'The commits add or remove a byte order mark.' }];
    }
    return null;
  }

  // What the dumps leave out, by mode, for the line of a difference.
  const LEFT_OUT = { comment: 'the comments are left out', text: 'the text values are masked',
    look: 'the look values are masked' };

  // What the layout leaves out, by mode, for the cause of a change of layout.
  const LEFT_OUT_OF = { comment: 'the comments', text: 'the text values',
    look: 'the look values' };

  // compare returns the problems of one changed file as a list of { fix, cause }, or [] for a
  // file whose two dumps are the same: dumpOf(bytes) returns { dump } or { problem, closes,
  // note }, and note is added to the cause of a file that does not parse.
  function compare(before, after, dumpOf, mode) {
    const dumps = [];
    for (const [name, bytes] of [['the start commit', before], ['HEAD', after]]) {
      const got = dumpOf(bytes);
      if (got.problem) {
        return [{ fix: 'parse', cause: `At ${name}, ${got.problem}.${got.note || ''}`,
          closes: got.closes, deep: got.deep }];
      }
      dumps.push(got.dump);
    }
    if (dumps[0] === dumps[1]) return [];
    const found = difference(dumps[0], dumps[1]);
    if (found.before.startsWith('LAYOUT') || found.after.startsWith('LAYOUT')) {
      return [{ fix: 'layout', cause: `The text outside ${LEFT_OUT_OF[mode]} has other white ` +
        'space or other characters at HEAD.' }];
    }
    return [{ fix: found.directive ? 'directive' : 'code', before: found.before,
      after: found.after, cause: `The first difference once ${LEFT_OUT[mode]}: ` +
        `${short(found.before)} became ${short(found.after)}.` }];
  }

  // classes returns the classes of a dump line, as the list of the keys of its CLASSES, or null.
  // An ELEMENT line is JSON, and a class list is the value of one of its attributes.
  function classes(line) {
    if (line.startsWith('ELEMENT ')) {
      try {
        const found = JSON.parse(line.slice(8))[2].map((attr) => attr[attr.length - 1])
          .filter((value) => typeof value === 'string' && value.startsWith('CLASSES '));
        return found.length ? found.flatMap((value) => value.slice(8).split(' ')) : null;
      } catch {
        return null;
      }
    }
    const at = line.indexOf('CLASSES ');
    return at < 0 ? null : line.slice(at + 8).split(' ');
  }

  // classChange returns the first class of the two lines of a difference that the table of
  // Tailwind does not know, or null for another difference.
  function classChange(before, after) {
    const one = classes(before);
    const two = classes(after);
    if (!one || !two) return null;
    for (let at = 0; at < Math.max(one.length, two.length); at += 1) {
      if (one[at] !== two[at]) {
        const raw = [one[at], two[at]].find((key) => key && key.startsWith('raw:'));
        return raw ? raw.slice(4) : null;
      }
    }
    return null;
  }

  return { plugins, kindDataWhy, folders, grammarsOf, pluginFor, extensionsOf, missing, dataOf,
    dumper, change };
};

module.exports.spawn = spawn;
module.exports.LIMIT_MS = LIMIT_MS;
