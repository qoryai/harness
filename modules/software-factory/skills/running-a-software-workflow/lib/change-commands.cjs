// The change commands that the composed modules offer: the rows of change-commands.json at the
// top of each module, in the form of schemas/change-commands.schema.json, read by moduleRows of
// lib/check-commands.cjs. A row names a command that changes the files of a checkout, such as
// the one that adds a package, with the arguments it takes and the paths it may change. The
// verb command runs one row (verbs/command.cjs), and refused, which the tool guard calls
// through the lock type, keeps every other way to run such a command closed:
// - only the agents of the roles developer and debugger, as roles.json binds them, run the
//   verb, and the main session runs it in no session;
// - no call but one of CHECKER runs the command of a row directly, in any session: the guard
//   compares the command word of each simple command of a shell call, as it reads them, with
//   the program of each row, and the words after its options, and the values that may follow
//   them, with the other words of the row or of one of its spellings. This steers the agent
//   to the verb; the wall and its proxy are the limit.
// No code here names a tool: a new tool is a row of a module.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const git = require('./git.cjs');
const repositorySettings = require('./repository-settings.cjs');
const secrets = require('./secrets.cjs');

// The key of qory.yaml, below harness.extensions.software-factory, that picks the module whose
// row a name runs when two modules offer it, and the forms of a name and of a module in it.
const PICKS = 'change_commands';
const NAME = /^[a-z][a-z0-9-]{0,39}$/;
const MODULE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
// The placeholder of the folder of the module in a command: {module} with no $ directly
// before it, as the schema of change-commands.json has it.
const MODULE_FOLDER = /(?<!\$)\{module\}/g;

// The roles whose agents run the verb, each with the agent of the stack software, which a
// roles.json without the role leaves in place.
const ROLES = [['developer', 'software-developer'], ['debugger', 'software-debugger']];

// The agent that checks the criteria of Verify, by its name, as it fills no role. It may run the
// command of a row directly: a criterion can state what such a command does, the agent runs it
// in a copy, and it may not run the verb.
const CHECKER = 'criteria-checker';

// The word of the verb in a shell command, as acceptance-lock reads the verb changes.
// shortcut: this reads the text of the command, so a command that builds the verb from parts
// is not found; replace it when the verb itself can tell the agent that called it.
const VERB = /checks\.cjs["']?\s+["']?command(?![\w-])/;

// The bytes that fingerprint reads at a time.
const CHUNK = 1024 * 1024;
// The most characters of the first line of a finding: the fix.
const LINE = 100;

// The fix of a failed git call of the verb.
const FIX = 'Run the verb in the checkout of the work';

module.exports = (lib) => {
  const { Missing, CHANGE_FILE, applies, cut, fileLabel, globs, moduleRows, plural,
    quote } = lib;
  const { agentOf, homeOf } = require('./roles.cjs')(lib);

  // changeRows returns { name, folder, rows } of each module with a change-commands.json.
  const changeRows = (plugin) => moduleRows(plugin, CHANGE_FILE);

  // filled returns the command of row with folder, the folder of its module, in place of each
  // {module} with no $ directly before it, in single quotes, as the shell reads one word.
  const filled = (row, folder) => row.command.replace(MODULE_FOLDER,
    () => `'${folder.replace(/'/g, "'\\''")}'`);

  // fit returns make(text), with text cut so that the first line keeps at most LINE
  // characters, and text keeps 8 characters at least.
  function fit(text, make) {
    const whole = make(text);
    const over = [...whole.split('\n')[0]].length - LINE;
    return over > 0 ? make(cut(text, Math.max(8, [...text].length - over))) : whole;
  }

  // offeredLines returns the line `change | <name> | <command> | module: <module>` of each
  // name that a module of plugin offers for files, the paths of the checkout: the first row of
  // the name in the module whose when applies, as rowFor reads it, with {module} unfilled.
  function offeredLines(plugin, files) {
    const lines = [];
    for (const { name: module, rows } of changeRows(plugin)) {
      const names = new Set();
      for (const row of rows) {
        if (names.has(row.name) || !applies(row, files)) continue;
        names.add(row.name);
        lines.push(`change | ${row.name} | ${row.command} | module: ${module}`);
      }
    }
    return lines;
  }

  // twoModules returns the first line of a name that two modules offer, a and b, cut to fit.
  const twoModules = (a, b, name) => fit(`${a} and ${b}`, (both) =>
    `Report to a member: ${both} both offer command ${name}.`);

  // picksOf returns the object change_commands of settings, the object software-factory, as a
  // Map of each name to the module that qory.yaml picks for it, or throws a Missing with the
  // fix of a value in another form. The schema lists the key with any names, so the names and
  // the modules are checked here.
  function picksOf(settings) {
    const value = settings && settings[PICKS];
    const out = new Map();
    if (value === undefined) return out;
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw new Missing(`Write ${PICKS} in qory.yaml as a map of command names to modules.`,
        ['Such as add: example-repo.']);
    }
    for (const [name, module] of Object.entries(value)) {
      if (!NAME.test(name) || typeof module !== 'string' || !MODULE.test(module)) {
        throw new Missing(fit(name, (shown) => `Write ${PICKS}.${shown} in qory.yaml as the ` +
          'name of a module.'), ['The name of a command is lower-case letters, digits and -, ' +
          'such as add, and its value is the name of a module, such as example-repo.']);
      }
      out.set(name, module);
    }
    return out;
  }

  // pickedRows returns the Map of picksOf for the guard, from the harness report of the
  // checkout of top, or an empty Map when it cannot be read: the verb reports such a fault.
  function pickedRows(top, env) {
    try {
      const got = repositorySettings.read({ top, env });
      return got.problem ? new Map() : picksOf(got.settings);
    } catch {
      return new Map();
    }
  }

  // setting returns the words of the pick of name in qory.yaml.
  const setting = (name) => `${PICKS}.${name} in qory.yaml`;

  // rowFor returns the rows of name for files, the paths of the checkout, with picks, the Map
  // of picksOf: { found } with the { module, folder, row } of the module that qory.yaml picks
  // for name, or of the one module that offers it, the first row of the module whose when
  // applies; { offered } with the names that the modules offer for files when no module offers
  // name; { modules } with the names of the modules when two or more offer it and qory.yaml
  // picks none; or { problem, more } when the pick of name is a module that offers no such row.
  function rowFor(modules, files, name, picks = new Map()) {
    const matching = [];
    const offered = new Set();
    for (const { name: module, folder, rows } of modules) {
      const fits = rows.filter((row) => applies(row, files));
      for (const row of fits) offered.add(row.name);
      const row = fits.find((one) => one.name === name);
      if (row) matching.push({ module, folder, row });
    }
    const pick = picks.get(name);
    if (pick !== undefined) {
      const picked = matching.find((one) => one.module === pick);
      if (picked) return { found: picked };
      const more = [`${cut(pick, 40)} offers no command ${name} for this checkout.`];
      if (!matching.length) return { problem: `Remove ${PICKS}.${name} from qory.yaml.`, more };
      const all = matching.map((one) => one.module).join(' or ');
      return { problem: fit(all, (shown) => `Set ${setting(name)} to ${shown}.`), more };
    }
    if (matching.length === 1) return { found: matching[0] };
    if (matching.length > 1) return { modules: matching.map((one) => one.module) };
    return { offered: [...offered].sort() };
  }

  // argumentProblem returns the finding, fix first, of args against the row of module, or
  // null. Each argument matches the pattern of the row whole; one that starts with - never
  // reaches here, as the check of the arguments of the verb stops it first. A pattern that is
  // no regular expression is a fault of the module.
  function argumentProblem({ module, row }, args, values) {
    const where = `The row is in ${fileLabel(module, CHANGE_FILE)}.`;
    if (!row.arguments) {
      return args.length ? `Give command ${row.name} no argument: its row takes none.\n${where}`
        : null;
    }
    if (args.length > row.arguments.max) {
      return `Give command ${row.name} at most ${plural(row.arguments.max, 'argument')}.\n` +
        `The call has ${args.length}.`;
    }
    let pattern;
    try {
      pattern = new RegExp(`^(?:${row.arguments.pattern})$`, 'u');
    } catch {
      return `Fix the pattern of command ${row.name}: it is no regular expression.\n${where}`;
    }
    const bad = args.find((one) => !pattern.test(one));
    return bad === undefined ? null : `Give command ${row.name} arguments that match the ` +
      `pattern of its row.\n${quote(secrets.shown(bad, values))} does not match ` +
      `${quote(row.arguments.pattern)}. ${where}`;
  }

  // fingerprint returns the words that change when the file of full changes: the SHA-256 of
  // its bytes, the target of a link, the mode of another entry, or gone.
  function fingerprint(full) {
    let stat;
    try {
      stat = fs.lstatSync(full);
    } catch {
      return 'gone';
    }
    if (stat.isSymbolicLink()) return `link ${fs.readlinkSync(full)}`;
    if (!stat.isFile()) return `mode ${stat.mode}`;
    const hash = crypto.createHash('sha256');
    const buffer = Buffer.alloc(CHUNK);
    let fd;
    try {
      fd = fs.openSync(full, 'r');
      for (let got = fs.readSync(fd, buffer); got > 0; got = fs.readSync(fd, buffer)) {
        hash.update(buffer.subarray(0, got));
      }
    } catch {
      return 'unread';
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
    }
    return `file ${hash.digest('hex')}`;
  }

  // snapshot returns { prints, tracked } of the checkout of top: prints is a Map of each path
  // that counts for the verb to its fingerprint, each tracked file and each untracked file
  // that git does not ignore, as git ls-files lists them, but those under .qory, which qory
  // leaves out of every commit; tracked is the Set of the tracked ones.
  // shortcut: it reads every such file before and after the command; read the stat data
  // first when a checkout is too large for that.
  function snapshot(top, env) {
    const list = (args) => git.names(git.ok(Missing, top, ['ls-files', ...args, '-z'], FIX,
      { env, raw: true, maxBuffer: git.MAX_LIST })).map((one) => one.text)
      .filter((text) => text && !git.isQory(text));
    const tracked = new Set(list(['--cached']));
    const prints = new Map();
    for (const text of [...tracked, ...list(['--others', '--exclude-standard'])]) {
      if (!prints.has(text)) prints.set(text, fingerprint(path.join(top, text)));
    }
    return { prints, tracked };
  }

  // changedPaths returns each path whose fingerprint differs between before and after, in
  // the order of its name: a new path, a changed one and a removed one.
  const changedPaths = (before, after) => [...new Set([...before.keys(), ...after.keys()])]
    .filter((file) => before.get(file) !== after.get(file)).sort();

  // matcher returns a function that reports whether a path of the checkout is below at, '' for
  // the top or a folder that ends with /, and matches a glob of list from there.
  const matcher = (list, at) => {
    const compiled = globs.compileGlobs(list);
    return (file) => file.startsWith(at) && globs.matchesAny(compiled, file.slice(at.length));
  };

  // changedWhen reports whether changed, the paths that the command of row changed, has a path
  // that a glob of when of row matches from at, such as the lockfile of an add: then the
  // installed versions changed, and the verb runs the fetch commands of the modules.
  const changedWhen = (row, changed, at = '') => changed.some(matcher(row.when, at));

  // outsideFinding returns the finding, fix first, of the paths of changed that no glob of
  // writes of row matches from at, or null. tracked is the Set of the tracked paths after the
  // command. The fix is always to undo the change to the first such path, as a generated file
  // outside writes, such as a migration, is a change to undo. When that path is untracked, in a
  // folder directly below the top, or below at, with no tracked file, the second line adds the
  // case of a folder of downloaded files, such as packages: report to a member that git should
  // ignore it, as the agent changes no ignore rule of the project itself.
  function outsideFinding(row, changed, tracked, values, at = '') {
    const writes = matcher(row.writes, at);
    const outside = changed.filter((file) => !writes(file));
    if (!outside.length) return null;
    const shown = (file) => secrets.shown(file, values);
    const allowed = `Command ${row.name} may change only ${cut(row.writes.join(', '), 120)}` +
      `${at ? ` in ${cut(shown(at), 60)}` : ''}. ` +
      `It changed ${plural(outside.length, 'path')} outside them.`;
    const first = outside[0];
    const from = first.startsWith(at) ? at.length : 0;
    const end = first.indexOf('/', from);
    const folder = end < 0 ? null : first.slice(0, end);
    const under = (file) => file.startsWith(`${folder}/`);
    let more = allowed;
    if (folder !== null && !tracked.has(first) && ![...tracked].some(under)) {
      const count = outside.filter(under).length;
      more = `When ${cut(shown(folder), 60)}/ holds only downloaded files, report to a member ` +
        `that git should ignore it: it has no tracked file, and git ignores none of the ` +
        `${plural(count, 'file')} that the command wrote there.\n${allowed}`;
    }
    return fit(shown(first), (name) => `Undo the change to ${name}: command ${row.name} may ` +
      `not change it.\n${more}`);
  }

  // wordsOf returns the words of text, split at white space.
  const wordsOf = (text) => text.trim().split(/\s+/);

  // runsRow returns true when words, the words of one simple command as the guard reads them,
  // after the env, variables and shells that it strips, run row: the command word has the
  // base name of the program of the row, and the other words of the row, or the words of one
  // of its spellings, come in a row from one of its first words: an option, which starts
  // with -, a word right after an option, which may be its value, as in --dir web, or the
  // first other word, where the reading stops. A word of a row later, as in <program> exec
  // <tool> add, or as an argument of another program, is no run.
  function runsRow(words, row) {
    const [program, ...rest] = wordsOf(row.command);
    if (!words.length || path.basename(words[0]) !== path.basename(program)) return false;
    const after = words.slice(1);
    const option = (at) => at >= 0 && after[at].startsWith('-');
    let last = 0;
    while (last < after.length && (option(last) || option(last - 1))) last += 1;
    return [rest, ...(row.spellings || []).map(wordsOf)].some((list) => {
      for (let at = 0; at <= last && at + list.length <= after.length; at += 1) {
        if (list.every((word, index) => after[at + index] === word)) return true;
      }
      return false;
    });
  }

  // checksOnly returns true when each command of calls, the words of the commands of a shell
  // call, runs checks.cjs: as the program, or as the first argument of its program.
  const checksOnly = (calls) => calls.length > 0 && calls.every((list) => {
    const at = list.findIndex((word) => path.basename(word) === 'checks.cjs');
    return at === 0 || at === 1;
  });

  // refused returns the start of the deny of the tool guard for a shell command, else null:
  // command is its text, main is true for the main session, agent the name of the agent of the
  // call, or null when the guard reads none, io the io of the lock reader, and words a
  // function that returns the words of each command of the call as the guard reads them. A
  // roles.json that cannot be read denies the verb. CHECKER is denied only the verb. Change
  // commands that cannot be read deny each other call but one that runs only checks.cjs, so
  // that the session can still end.
  function refused({ command, main, agent, io, words }) {
    if (VERB.test(String(command))) {
      let allowed = false;
      try {
        const home = homeOf(io().plugin);
        allowed = !main && agent !== null &&
          ROLES.some(([role, fallback]) => agentOf(home, role, fallback) === agent);
      } catch {
        allowed = false;
      }
      if (!allowed) {
        return 'Leave checks.cjs command to the developer and the debugger.\nOnly the agents ' +
          'of those roles change files with the commands of the modules. ';
      }
    }
    if (agent === CHECKER) return null;
    let modules;
    try {
      modules = changeRows(io().plugin);
    } catch (error) {
      if (checksOnly(words())) return null;
      if (!(error instanceof Missing)) {
        return 'Report to a member: the change commands of the modules cannot be read.\n' +
          'The guard denies each shell command until they can. ';
      }
      return `${cut(error.message.split('\n')[0], LINE)}\nThe guard reads the change ` +
        'commands of the modules from that file. ';
    }
    const rows = modules.flatMap(({ name: module, rows: list }) =>
      list.map((row) => ({ module, row })));
    if (!rows.length) return null;
    const calls = words();
    // The guard denies the rows of every module, and names the row that the verb runs for a
    // name that qory.yaml picks a module for, as the verb reads the same pick.
    let picks = null;
    for (const { row } of rows) {
      if (!calls.some((list) => runsRow(list, row))) continue;
      picks = picks || pickedRows(io().cwd, io().env);
      const picked = picks.has(row.name) && rows.find((one) => one.row.name === row.name &&
        one.module === picks.get(row.name));
      const runs = picked && picked.row.command !== row.command
        ? `For this repository, it runs ${cut(picked.row.command, 80)}, the row of ` +
          `${cut(picked.module, 40)}. ` : '';
      return fit(row.command, (shown) => `Run checks.cjs command ${row.name} in place of ` +
        `${shown}.\n${runs}Only that verb runs the change commands of the modules. `);
    }
    return null;
  }

  return { changeRows, filled, offeredLines, rowFor, argumentProblem, snapshot, changedPaths,
    changedWhen, outsideFinding, twoModules, picksOf, changeRefused: refused };
};
