// The check commands that the composed modules offer: the rows of check-commands.json at the
// top of each module, in the form of schemas/check-commands.schema.json, read from the folders
// that moduleFolders of core returns. The kinds of a plan, targeted and serve: the verb
// commands prints them for the build planner, and the check of ## Commands of a build plan and
// a proposal reads them for a Source of the form "module: <name>". The kind targeted takes a
// row of each module, one per test tool.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('./git.cjs');
const { SCHEMAS } = require('./template.cjs');

const FILE = 'check-commands.json';
// The file of the change commands of a module, in the form of
// schemas/change-commands.schema.json, which lib/change-commands.cjs reads with moduleRows.
const CHANGE_FILE = 'change-commands.json';
// fileLabel returns the words of a finding for the file base of the module name, such as
// "check-commands.json of the module vitest". The words name no path, so a person does not
// look for the file in the checkout of the run; the name finds the module where its
// repository keeps it and in the harness home, where qory composes it at modules/<name>/.
const fileLabel = (name, base = FILE) => `${base} of the module ${name}`;
// The most bytes of one check-commands.json: a module has a few rows.
const MAX_BYTES = 256 * 1024;
// The most characters of the first line of a finding: the fix.
const LINE = 100;
// The kinds that take the row of each module, each for the files of its tests. Another kind
// takes the row of one module.
const BY_TESTS = new Set(['targeted']);
// A placeholder of a command: {path} or {folder} with no $ directly before it. The schema of
// check-commands.json has the same pattern, and the code that fills a command reads it here.
const PLACEHOLDER = /(?<!\$)\{(?:path|folder)\}/g;
// The columns of the table ## Commands of a build plan and of a proposal.
const COMMAND_COLUMNS = ['Kind', 'Command', 'Test files', 'Result file', 'Result format',
  'Source'];

module.exports = (lib) => {
  const { Missing, cut, globs, moduleFolders, readFile, schema } = lib;

  const loaded = new Map();
  // rowSchema returns the schema of the file base, check-commands.json or
  // change-commands.json, read once.
  const rowSchema = (base = FILE) => {
    if (!loaded.has(base)) loaded.set(base, schema.load(SCHEMAS, base.replace(/\.json$/, '')));
    return loaded.get(base);
  };
  // kinds returns the kinds of a row, which are those of a plan, in the order of the schema.
  const kinds = () => rowSchema().schema.items.properties.kind.enum;

  // fitted returns make(label), where label is the fileLabel of the file base of the module
  // name, with name cut so that the first line of the text keeps at most LINE characters. A
  // line that is longer for another reason keeps a name of 4 characters at least.
  function fitted(name, make, base = FILE) {
    const whole = make(fileLabel(name, base));
    const over = [...whole.split('\n')[0]].length - LINE;
    return over > 0 ? make(fileLabel(cut(name, Math.max(4, [...name].length - over)), base))
      : whole;
  }

  // moduleRows returns { name, rows } of each module with a file base, check-commands.json
  // or change-commands.json, in the order of moduleFolders. A file that is no regular file,
  // has more than MAX_BYTES or breaks the schema of base exits 3, with each finding of the
  // schema.
  function moduleRows(plugin, base = FILE) {
    const found = [];
    for (const { name, folder } of moduleFolders(plugin)) {
      const file = path.join(folder, base);
      const label = fileLabel(name, base);
      const fail = (make, more) => new Missing(fitted(name, make, base), more);
      let stat;
      try {
        stat = fs.statSync(file);
      } catch (error) {
        if (error && error.code === 'ENOENT') continue;
        throw fail((shown) => `Fix ${shown}: it cannot be read.`, [`${file} cannot be read.`]);
      }
      if (!stat.isFile()) {
        throw fail((shown) => `Fix ${shown}: make it a regular file.`, [`${file} is no file.`]);
      }
      if (stat.size > MAX_BYTES) {
        throw fail((shown) => `Cut ${shown} to at most ${MAX_BYTES / 1024} KB.`,
          [`It has ${stat.size} bytes.`]);
      }
      // A file that does not parse gets its fix with the label cut to fit, as above.
      let data;
      try {
        data = JSON.parse(readFile(file, label));
      } catch (error) {
        if (error instanceof Missing) throw error;
        throw fail((shown) => `Write ${shown} as valid JSON.`, [`${label} does not parse.`]);
      }
      // Each finding of the schema has a first line, so each gets a cut that fits it, and a
      // finding with a cut name gets the whole path on its second line. byLabel keeps the
      // findings of each label, so that the schema checks data once per label.
      const byLabel = new Map();
      const errorsOf = (shown) => {
        if (!byLabel.has(shown)) byLabel.set(shown, schema.errors(rowSchema(base), data, shown));
        return byLabel.get(shown);
      };
      const errors = errorsOf(label).map((text, at) => {
        const fit = fitted(name, (shown) => errorsOf(shown)[at], base);
        if (fit === text) return fit;
        const [first, ...more] = fit.split('\n');
        return [first, `The file is ${label}.`, ...more].join('\n');
      });
      if (errors.length) throw new Missing(errors[0], errors.slice(1), true);
      found.push({ name, rows: data });
    }
    return found;
  }

  // listed returns each path of bytes, the output of git ls-files -z, that is UTF-8 text. A
  // path that is not matches no glob, so it is left out. The verb and the check both read
  // the files of a checkout through it, so that they agree.
  const listed = (bytes) => git.names(bytes).filter((one) => one.utf8 && one.text)
    .map((one) => one.text);

  // trackedFiles returns each path that git ls-files lists in the checkout of cwd, as listed
  // returns them, or null when cwd is in no checkout, such as the folder of a push check.
  function trackedFiles(cwd, env) {
    const top = git.git(cwd, ['rev-parse', '--show-toplevel'], { env });
    if (top.error || top.status !== 0) return null;
    const ran = git.git(top.stdout.trim(), ['ls-files', '-z'], { env, raw: true });
    if (ran.error || ran.status !== 0) return null;
    return listed(ran.stdout);
  }

  // applies reports whether row applies to files: each glob of when matches a file. With files
  // null every row applies.
  const applies = (row, files) => files === null || row.when.every((glob) => {
    const compiled = globs.compileGlobs([glob]);
    return files.some((file) => globs.matchesAny(compiled, file));
  });

  // offers returns a Map of each kind to the modules that offer it, in the order of the
  // modules, each { module, row }: the first row of the kind in the module that applies to
  // files, or every row of the kind with files null.
  function offers(modules, files) {
    const byKind = new Map(kinds().map((kind) => [kind, []]));
    for (const { name, rows } of modules) {
      for (const kind of kinds()) {
        const matching = rows.filter((row) => row.kind === kind && applies(row, files));
        const taken = files === null ? matching : matching.slice(0, 1);
        for (const row of taken) byKind.get(kind).push({ module: name, row });
      }
    }
    return byKind;
  }

  // sharedFile returns { at, path } of the first of files that two or more of lists match,
  // each a list of globs: the places of those lists and the file. It returns null when no
  // file matches two. The cost grows with lists x globs x tracked files.
  function sharedFile(lists, files) {
    if (lists.length < 2) return null;
    const compiled = lists.map((list) => globs.compileGlobs(list));
    for (const file of files) {
      const at = compiled.flatMap((one, place) => (globs.matchesAny(one, file) ? [place] : []));
      if (at.length > 1) return { at, path: file };
    }
    return null;
  }

  // placeholders returns each placeholder of command, in order, such as ['{path}'].
  const placeholders = (command) => command.match(PLACEHOLDER) || [];

  // testsRule returns what the Test files of a row of kind are: 'needed' or 'none'.
  const testsRule = (kind) => (BY_TESTS.has(kind) ? 'needed' : 'none');

  // testFiles returns the globs of cell, the Test files cell of a table of commands, as
  // lineText writes them: each in backticks, with commas or spaces between them. It returns
  // null for none and for an empty cell, and undefined for a cell in another form. A glob and
  // a list of globs follow the rule of tests in the schema of check-commands.json: its
  // pattern, its most characters and its most globs.
  function testFiles(cell) {
    const text = cell.trim();
    if (text === '' || text === 'none' || text === '`none`') return null;
    const found = [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
    const rest = text.replace(/`[^`]+`/g, '');
    const rule = rowSchema().schema.items.properties.tests;
    const pattern = new RegExp(rule.items.pattern);
    const fits = (glob) => [...glob].length <= rule.items.maxLength && pattern.test(glob);
    return found.length && found.length <= rule.maxItems && found.every(fits) &&
      /^[\s,]*$/.test(rest) ? found : undefined;
  }

  // kindWords returns the kinds of list in words, with the verb for their number, such as
  // "targeted and serve have" from have, or "targeted takes" from take.
  const kindWords = (list, verb) => `${names(list, 'and')} ` +
    (list.length > 1 ? verb : { have: 'has' }[verb] || `${verb}s`);

  // names returns the names of list, one module each, joined with word, such as "jest or
  // vitest", and with commas from three names on, such as "ava, jest, or vitest".
  const names = (list, word) => {
    if (list.length < 3) return list.join(` ${word} `);
    return `${list.slice(0, -1).join(', ')}, ${word} ${list[list.length - 1]}`;
  };

  // lineText returns the line of a command as the verb prints it: the kind, the command, the
  // globs of tests, each in backticks, the result file, its format and the module, with none
  // for a member that the row lacks. The App address of serve is on the line after it.
  const lineText = ({ kind, module, row }) => [kind, row.command,
    row.tests ? row.tests.map((glob) => `\`${glob}\``).join(', ') : 'none',
    row.result ? row.result.file : 'none', row.result ? row.result.format : 'none',
    `module: ${module}`].join(' | ') + (row.address ? `\nApp address: ${row.address}` : '');

  // offeredCommands returns { lines } of the modules of plugin for the checkout whose top
  // folder is top: one line per module that offers a kind of a plan. A failed git ls-files
  // exits 3.
  function offeredCommands({ plugin, env, top }) {
    const files = listed(git.ok(Missing, top, ['ls-files', '-z'],
      'Run commands in the checkout of the work', { env, raw: true }));
    const byKind = offers(moduleRows(plugin), files);
    return { lines: kinds().flatMap((kind) => byKind.get(kind).map((one) => ({ kind, ...one }))) };
  }

  // checkoutFiles returns the tracked files of the checkout of folder in the check of context,
  // read once: '.', the working folder, or the path of a folder of the run below it, which is
  // the top of a checkout. It returns null when the check has none: a push check, a check in a
  // folder that is in no checkout, a folder that is no top of a checkout, a folder of null, which
  // the run lacks, and end --offline, which runs no program.
  function checkoutFiles(context, folder = '.') {
    if (context.offline || context.mode !== 'check' || !context.workingFolder ||
      folder === null) return null;
    if (folder === '.') {
      if (context.trackedFiles === undefined) {
        context.trackedFiles = trackedFiles(context.workingFolder, context.env);
      }
      return context.trackedFiles;
    }
    if (!context.folderFiles) context.folderFiles = new Map();
    if (!context.folderFiles.has(folder)) {
      const top = path.join(context.workingFolder, folder);
      context.folderFiles.set(folder, isTop(top, context.env) ? trackedFiles(top, context.env)
        : null);
    }
    return context.folderFiles.get(folder);
  }

  // isTop reports whether folder is the top folder of a checkout: git finds the checkout of a
  // folder above it too.
  function isTop(folder, env) {
    const ran = git.git(folder, ['rev-parse', '--show-toplevel'], { env });
    if (ran.error || ran.status !== 0) return false;
    try {
      return fs.realpathSync(ran.stdout.trim()) === fs.realpathSync(folder);
    } catch {
      return false;
    }
  }

  // moduleSource returns null when module offers command for kind, as offers reads the files of
  // the checkout of folder, as checkoutFiles takes it, or why not. A push check, and a check in
  // a folder that is in no checkout, take a row of any when. end --offline checks nothing here.
  // shortcut: a push check has no checkout, so a row of any when counts there; replace it when
  // qory gives the push check the list of files.
  function moduleSource(context, kind, module, command, folder = '.') {
    // end --offline runs no program and reads no variable but HOME, so it checks no such
    // Source: the push check of the version checked it.
    if (context.offline) return null;
    if (!context.moduleOffers) context.moduleOffers = new Map();
    if (!context.moduleOffers.has(folder)) {
      context.moduleOffers.set(folder, offers(moduleRows(context.plugin),
        checkoutFiles(context, folder)));
    }
    const rows = (context.moduleOffers.get(folder).get(kind) || [])
      .filter((one) => one.module === module).map((one) => one.row.command);
    if (rows.includes(command)) return null;
    if (!rows.length) {
      return `module ${cut(module, 40)} offers no ${kind} command for this checkout`;
    }
    return `module ${cut(module, 40)} offers another ${kind} command`;
  }

  return {
    offeredCommands, lineText, moduleSource, checkoutFiles, isTop,
    sharedFile, placeholders, testsRule,
    testFiles, COMMAND_COLUMNS, PLACEHOLDER, moduleRows, applies, listed,
    CHANGE_FILE, fileLabel,
    // The kinds whose row has Test files and whose command may have a placeholder, in words
    // with a verb, as kindWords returns them.
    testKinds: (verb) => kindWords([...BY_TESTS], verb),
    pathKinds: (verb) => kindWords([...BY_TESTS], verb),
    // rowNumbers returns list, the numbers of rows, in words: "1 and 2", or "1, 2, and 3".
    rowNumbers: (list) => names(list.map(String), 'and'),
  };
};
