// The check commands that the composed modules offer: the rows of check-commands.json at the
// top of each module, in the form of schemas/check-commands.schema.json, read from the folders
// that moduleFolders of core returns. The verb commands prints them for the build planner, and
// the check of ## Commands of a build plan and a proposal reads them for a Source of the form
// "module: <name>". The kinds are those of a plan, targeted and serve. A repository picks one
// module for a kind under harness.extensions.software-factory.check_commands of its qory.yaml.
// The kind targeted takes a row of each module, one per test tool, while no tracked file
// matches the tests of two.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('./git.cjs');
const repositorySettings = require('./repository-settings.cjs');
const { SCHEMAS } = require('./template.cjs');

const FILE = 'check-commands.json';
// The file of the change commands of a module, in the form of
// schemas/change-commands.schema.json, which lib/change-commands.cjs reads with moduleRows.
const CHANGE_FILE = 'change-commands.json';
// The file of the image resolver of a module, in the form of schemas/app-images.schema.json,
// which the lock reads with moduleRows.
const APP_IMAGES_FILE = 'app-images.json';
// fileLabel returns the words of a finding for the file base of the module name, such as
// "check-commands.json of the module vitest". The words name no path, so a person does not
// look for the file in the checkout of the run; the name finds the module where its
// repository keeps it and in the harness home, where qory composes it at modules/<name>/.
const fileLabel = (name, base = FILE) => `${base} of the module ${name}`;
const KEY = 'check_commands';
// The most bytes of one check-commands.json: a module has a few rows.
const MAX_BYTES = 256 * 1024;
// The most characters of the first line of a finding: the fix.
const LINE = 100;
// The kinds that take the row of each module, each for the files of its tests. Another kind
// takes the row of one module.
const BY_TESTS = new Set(['targeted']);
// A placeholder of a command: {path} or {folder} with no $ or \ directly before it. The schema
// of check-commands.json has the same pattern, and the code that fills a command reads it here.
// The shell reads \{path} as text, so a value there would be outside the quotes of fill.
const PLACEHOLDER = /(?<![$\\])\{(?:path|folder)\}/g;
// The fields of a failed test that a rerun template of a targeted row takes, in the order of
// their positional parameters, and a placeholder of one, by the rule of PLACEHOLDER.
const RERUN_FIELDS = Object.freeze(['file', 'classname', 'name']);
const RERUN_PLACEHOLDER = /(?<!\$)\{(?:file|classname|name)\}/g;
// The columns of the table ## Commands of a build plan and of a proposal.
const COMMAND_COLUMNS = ['Kind', 'Command', 'Test files', 'Result file', 'Result format',
  'Rerun', 'Source'];
// The place of Rerun in COMMAND_COLUMNS, and the columns of the table that plans and proposals
// had before the column Rerun: a stored version may still have them.
const RERUN_AT = COMMAND_COLUMNS.indexOf('Rerun');
const OLD_COMMAND_COLUMNS = COMMAND_COLUMNS.filter((name) => name !== 'Rerun');

// withRerun returns found, a table as table of core's lib/markdown.cjs reads it, with the
// header COMMAND_COLUMNS and the Rerun none in each row when its header is OLD_COMMAND_COLUMNS,
// else found unchanged.
function withRerun(found) {
  if (!found || found.header.join('|') !== OLD_COMMAND_COLUMNS.join('|')) return found;
  const cells = (row) => Array.from({ length: Math.max(row.length, RERUN_AT) },
    (unused, at) => (row[at] === undefined ? '' : row[at]));
  return { ...found, header: [...COMMAND_COLUMNS], rows: found.rows.map((row) => {
    const all = cells(row);
    return [...all.slice(0, RERUN_AT), 'none', ...all.slice(RERUN_AT)];
  }) };
}

module.exports = (lib) => {
  const { Missing, cut, globs, moduleFolders, plainLine, pluginHome, quote, readDemoSurface,
    readFile, schema, short } = lib;
  const readers = require('./result-readers.cjs')(lib);

  const loaded = new Map();
  // rowSchema returns the schema of the file base, check-commands.json, change-commands.json
  // or app-images.json, read once.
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

  // demoAddress returns the address of the demo surface of the harness of plugin, as
  // readDemoSurface of core reads it for verb, with the name of the surface as surface:
  // { kind, pattern, surface }. With no plugin, no harness home or no demo surface, the kind is
  // url, the rule of an app that a browser opens.
  function demoAddress(plugin, verb) {
    const surface = plugin && pluginHome(plugin) ? readDemoSurface(plugin, verb) : null;
    return surface ? { ...surface.address, surface: surface.surface } : { kind: 'url' };
  }

  // fitsAddress reports whether value, an App address with no backticks or null for none,
  // fits address, as demoAddress returns it: url needs an http or https URL, none no value,
  // and pattern a value that the whole pattern matches.
  function fitsAddress(value, address) {
    if (address.kind === 'none') return value === null;
    if (value === null) return false;
    if (address.kind === 'pattern') return new RegExp(`^(?:${address.pattern})$`, 'u').test(value);
    return /^https?:\/\//.test(value);
  }

  // surfaceAddress returns the finding of an App address whose value and plain are as
  // appAddress of lib/plan.cjs returns them, on demo, an address of demoAddress whose kind is
  // none or pattern, with where the place of its line, such as "## Summary of build-plan.md":
  // on none, any line; on pattern, no line or a value that the pattern does not match whole.
  // It returns null when the address fits.
  function surfaceAddress(value, plain, demo, where) {
    if (demo.kind === 'none') {
      return value === null ? null : `Remove the line App address from ${where}.\nThe demo ` +
        `surface ${demo.surface} has no address.`;
    }
    const needs = `The demo surface ${demo.surface} needs an address that matches ` +
      `${quote(short(demo.pattern, 80))}.`;
    if (value === null) return `Add the line "App address: <address>" to ${where}.\n${needs}`;
    if (fitsAddress(plain, demo)) return null;
    return `Set the App address in ${where} to an address of the demo surface.\n${needs} The ` +
      `value is ${quote(short(value, 80))}.`;
  }

  // moduleRows returns { name, folder, rows } of each module with a file base, check-commands.json,
  // change-commands.json or app-images.json, in the order of moduleFolders. A file that is no
  // regular file, has more than MAX_BYTES or breaks the schema of base exits 3, with each
  // finding of the schema, and so does a row of check-commands.json with a Result format that
  // no composed module reads, or a serve row whose address does not fit the address of the
  // demo surface (fitsAddress).
  function moduleRows(plugin, base = FILE) {
    const found = [];
    const demo = base === FILE ? demoAddress(plugin, 'commands') : null;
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
      const { formats, readerOf } = base === FILE ? readers.readersOf(plugin) : {};
      const at = base === FILE ? data.findIndex((row) => row.result && !readerOf(row.result.format))
        : -1;
      if (at !== -1) {
        // A finding with a cut name gets the whole path on its second line, as above.
        const make = (shown) => readers.noReader(`Set /${at}/result/format of ${shown} to`,
          quote(data[at].result.format), formats);
        const fit = fitted(name, make);
        const [first, ...more] = fit.split('\n');
        throw new Missing(fit === make(label) ? fit
          : [first, `The file is ${label}.`, ...more].join('\n'));
      }
      const wrong = demo ? data.findIndex((row) => row.kind === 'serve' &&
        !fitsAddress(row.address === undefined ? null : row.address, demo)) : -1;
      if (wrong !== -1) {
        const given = data[wrong].address;
        throw fail((shown) => {
          if (demo.kind === 'none') return `Remove /${wrong}/address from ${shown}.`;
          if (given === undefined) return `Add the member address to /${wrong} of ${shown}.`;
          return `Set /${wrong}/address of ${shown} to ` +
            `${demo.kind === 'url' ? 'an http or https URL' : 'an address of the demo surface'}.`;
        },
        [`${demo.surface ? `The demo surface ${demo.surface} ` : 'The browser '}` +
          `${demo.kind === 'none' ? 'has no address'
            : demo.kind === 'url' ? 'opens an http or https URL'
              : `needs an address that matches ${short(demo.pattern, 80)}`}, and the address ` +
          `is ${given === undefined ? 'missing' : quote(short(given, 80))}.`]);
      }
      found.push({ name, folder, rows: data });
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

  // shared returns { modules, path } of the first of files that the tests of the rows of two
  // or more of offered match: the modules of those rows and the file, or null. Only the verb
  // pays the cost of sharedFile here, with two or more modules for a kind of BY_TESTS and no
  // pick.
  function shared(offered, files) {
    const both = sharedFile(offered.map((one) => one.row.tests), files);
    return both && { modules: both.at.map((place) => offered[place].module), path: both.path };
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

  // picks returns the object check_commands of settings, the object software-factory, or {}.
  // A value in another form exits 3 with the findings of the schema, as limits of
  // lib/limits.cjs does for its key, each with the qory.yaml of folder (fileOf).
  function picks(settings, folder = '.') {
    const findings = repositorySettings.check(settings, [KEY]).map((one) => fileOf(one, folder));
    if (findings.length) throw new Missing(findings[0], findings.slice(1), true);
    return (settings && settings[KEY]) || {};
  }

  // fileOf returns finding, a finding on a setting of qory.yaml, with the qory.yaml of folder
  // named at the end of its second line, for a folder of the run other than '.': its picks
  // come from that file. The first line keeps the words "in qory.yaml": with the path of the
  // folder it would pass the limit of a first line, and a point of the run takes its text
  // from the second line.
  function fileOf(finding, folder) {
    if (folder === '.' || folder === null) return finding;
    const [first, second, ...more] = finding.split('\n');
    const file = `The file is ${folder}/qory.yaml.`;
    return [first, second === undefined ? file : `${second} ${file}`, ...more].join('\n');
  }

  // folderSettings returns the object software-factory of the settings of folder, a folder of
  // the run below the working folder of context, from its entry in qory.change_requests of the
  // inputs of context (entryExtensions), or undefined with no inputs or a folder of null. A
  // fault of the inputs exits 3.
  function folderSettings(context, folder) {
    if (folder === null || !context.inputs) return undefined;
    const got = repositorySettings.readQory(context.workingFolder || process.cwd(),
      context.inputs, context.env);
    const found = got.problem ? { problem: 'Give --inputs the inputs.json that qory wrote ' +
      'for the run.', more: [`${got.problem}.`] }
      : repositorySettings.entryExtensions(got.qory, folder);
    if (found.problem) throw new Missing(found.problem, found.more);
    return found.settings;
  }

  // names returns the names of list, one module each, joined with word, such as "jest or
  // vitest", and with commas from three names on, such as "ava, jest, or vitest".
  const names = (list, word) => {
    if (list.length < 3) return list.join(` ${word} `);
    return `${list.slice(0, -1).join(', ')}, ${word} ${list[list.length - 1]}`;
  };

  // setting returns the words of the pick of kind in qory.yaml, with its whole path, as a
  // person writes it in qory.yaml.
  // For a folder of the run other than '.', it names the qory.yaml of that folder.
  const setting = (kind, folder = '.') => `harness.extensions.software-factory.${KEY}.${kind} ` +
    `in ${folder === '.' || folder === null ? '' : `${folder}/`}qory.yaml`;

  // pickLine returns { line, named }: line is the first line of a finding on the pick of kind,
  // the fix, with the names of modules when it keeps at most LINE characters, else with no
  // name, and named says which.
  function pickLine(kind, modules) {
    const full = `Set ${setting(kind)} to ${names(modules, 'or')}.`;
    return [...full].length <= LINE ? { line: full, named: true }
      : { line: `Set ${setting(kind)} to one module.`, named: false };
  }

  // choose returns { lines, findings } for the offers of byKind and the picks of chosen: one
  // { kind, module, row } per kind that a module offers. A pick wins for its kind. Two modules
  // or more for a kind with no pick, and a pick of a module that offers no command for its
  // kind, are findings, the fix first. The line after the fix names the modules. A kind of
  // BY_TESTS with no pick gets one line per module, and a finding only when one of files, the
  // tracked files of the checkout, matches the tests of two modules. With no such file the
  // kind needs no pick, so the fix of a pick of a module that offers nothing is to take the
  // pick out of qory.yaml. only has the kinds to choose for.
  function choose(byKind, chosen, files, only = kinds()) {
    const lines = [];
    const findings = [];
    for (const kind of only) {
      const offered = byKind.get(kind);
      const modules = offered.map((one) => one.module);
      const pick = Object.hasOwn(chosen, kind) ? chosen[kind] : undefined;
      if (pick !== undefined) {
        const picked = offered.find((one) => one.module === pick);
        if (picked) {
          lines.push({ kind, ...picked });
        } else if (offered.length && BY_TESTS.has(kind) && !shared(offered, files)) {
          findings.push(`Remove harness.extensions.software-factory.${KEY}.${kind} from ` +
            `qory.yaml.\n${cut(pick, 40)} offers no ${kind} check command for this checkout.`);
        } else if (offered.length) {
          const { line, named } = pickLine(kind, modules);
          const offer = modules.length === 1 ? 'offers' : 'offer';
          findings.push(`${line}\n${cut(pick, 40)} offers no ${kind} check command for this ` +
            `checkout.${named ? '' : ` ${names(modules, 'and')} ${offer} one.`}`);
        } else {
          findings.push(`Remove harness.extensions.software-factory.${KEY}.${kind} from ` +
            `qory.yaml.\nNo module offers ${kind} check commands for this checkout.`);
        }
      } else if (offered.length === 1) {
        lines.push({ kind, ...offered[0] });
      } else if (BY_TESTS.has(kind)) {
        const both = shared(offered, files);
        if (both) {
          const example = short(plainLine(both.path), 80);
          findings.push(`${pickLine(kind, both.modules).line}\n${names(both.modules, 'and')} ` +
            `offer ${kind} commands for the same files, such as ${example}.`);
        } else {
          for (const one of offered) lines.push({ kind, ...one });
        }
      } else if (offered.length > 1) {
        findings.push(`${pickLine(kind, modules).line}\n${names(modules, 'and')} offer ` +
          `${kind} check commands.`);
      }
    }
    return { lines, findings };
  }

  // lineText returns the line of a command as the verb prints it: the kind, the command, the
  // globs of tests, each in backticks, the result file, its format, the rerun template and the
  // module, with none for a member that the row lacks. The App address of serve is on the line
  // after it.
  const lineText = ({ kind, module, row }) => [kind, row.command,
    row.tests ? row.tests.map((glob) => `\`${glob}\``).join(', ') : 'none',
    row.result ? row.result.file : 'none', row.result ? row.result.format : 'none',
    row.rerun || 'none', `module: ${module}`].join(' | ') +
    (row.address ? `\nApp address: ${row.address}` : '');

  // rerunFields returns each placeholder of template, a rerun template, in order, such as
  // ['{name}'].
  const rerunFields = (template) => template.match(RERUN_PLACEHOLDER) || [];

  // offeredCommands returns { lines, findings } of the modules of plugin for the checkout whose
  // top folder is top, with the picks of settings, the object software-factory. A failed git
  // ls-files exits 3.
  function offeredCommands({ plugin, env, top, settings, folder = '.' }) {
    const files = listed(git.ok(Missing, top, ['ls-files', '-z'],
      'Run commands in the checkout of the work', { env, raw: true }));
    const got = choose(offers(moduleRows(plugin), files), picks(settings, folder), files);
    return { lines: got.lines, findings: got.findings.map((one) => fileOf(one, folder)) };
  }

  // offeredTargeted returns { rows, findings } of the targeted commands that offeredCommands
  // returns for the same arguments: rows in the form of commandsOf of lib/plan.cjs, each with
  // its module as offered in place of a number. A path of paths counts as a tracked file, so
  // that two modules never both match it.
  function offeredTargeted({ plugin, env, top, settings, folder = '.', paths }) {
    const files = listed(git.ok(Missing, top, ['ls-files', '-z'],
      'Run targeted in the checkout of the work', { env, raw: true }));
    const { lines, findings } = choose(offers(moduleRows(plugin), files),
      picks(settings, folder), [...files, ...paths], ['targeted']);
    return { findings: findings.map((one) => fileOf(one, folder)),
      rows: lines.map(({ module, row }) => ({ offered: module, command: row.command,
        tests: row.tests, resultFile: row.result ? row.result.file : null,
        format: row.result ? row.result.format : null, rerun: row.rerun || null,
        source: `module: ${module}` })) };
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
  // the checkout of folder, as checkoutFiles takes it, or why not. A pick of another module for
  // kind counts: the module of a pick is the one that offers kind. The picks are those of the
  // qory.yaml of folder: of the run's repository for '.', else of its entry in
  // qory.change_requests (folderSettings), and none for a folder that the run lacks. A push
  // check, and a check in a folder that is in no checkout, take a row of any when. end
  // --offline checks nothing here.
  // shortcut: a push check has no checkout, so a row of any when counts there; replace it when
  // qory gives the push check the list of files.
  function moduleSource(context, kind, module, command, folder = '.') {
    // end --offline runs no program and reads no variable but HOME, so it checks no such
    // Source: the push check of the version checked it.
    if (context.offline) return null;
    if (!context.moduleOffers) context.moduleOffers = new Map();
    if (!context.moduleOffers.has(folder)) {
      const files = checkoutFiles(context, folder);
      const settings = folder === '.' ? context.extensions()['software-factory']
        : folderSettings(context, folder);
      context.moduleOffers.set(folder, { byKind: offers(moduleRows(context.plugin), files),
        chosen: picks(settings === undefined ? {} : settings, folder) });
    }
    const { byKind, chosen } = context.moduleOffers.get(folder);
    const pick = Object.hasOwn(chosen, kind) ? chosen[kind] : undefined;
    const rows = (byKind.get(kind) || []).filter((one) => one.module === module &&
      (pick === undefined || pick === module)).map((one) => one.row.command);
    if (rows.includes(command)) return null;
    if (pick !== undefined && pick !== module) {
      return `${setting(kind, folder)} picks ${cut(pick, 40)}`;
    }
    if (!rows.length) {
      return `module ${cut(module, 40)} offers no ${kind} command for this checkout`;
    }
    return `module ${cut(module, 40)} offers another ${kind} command`;
  }

  return {
    demoAddress, fitsAddress, surfaceAddress, offeredCommands, offeredTargeted, lineText,
    moduleSource, checkoutFiles, isTop, sharedFile, placeholders, testsRule, testFiles,
    COMMAND_COLUMNS,
    OLD_COMMAND_COLUMNS, withRerun, PLACEHOLDER, RERUN_FIELDS, rerunFields, moduleRows, applies,
    listed, CHANGE_FILE, APP_IMAGES_FILE, fileLabel,
    // The kinds whose row has Test files and whose command may have a placeholder, in words
    // with a verb, as kindWords returns them.
    testKinds: (verb) => kindWords([...BY_TESTS], verb),
    pathKinds: (verb) => kindWords([...BY_TESTS], verb),
    // rowNumbers returns list, the numbers of rows, in words: "1 and 2", or "1, 2, and 3".
    rowNumbers: (list) => names(list.map(String), 'and'),
  };
};
