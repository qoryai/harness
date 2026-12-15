// The check commands that the composed modules offer: the rows of check-commands.json at the
// top of each module, in the form of schemas/check-commands.schema.json, read from the folders
// that moduleFolders of core returns. The verb commands prints them for the build planner, and
// the check of ## Commands of a build plan and a proposal reads them for a Source of the form
// "module: <name>". A repository picks one module for a kind under
// harness.extensions.software-factory.check_commands of its qory.yaml. The kind targeted takes
// a row of each module, one per test tool, while no tracked file matches the tests of two. A
// row of the kind install is no check: installOf picks it for the step manifest of the
// acceptance lock and for the start of the full row, and the setting install_command counts in
// its place.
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
// fileLabel returns the words of a finding for the file base of the module name, such as
// "check-commands.json of the module vitest". The words name no path, so a person does not
// look for the file in the checkout of the run; the name finds the module where its
// repository keeps it and in the harness home, where qory composes it at modules/<name>/.
const fileLabel = (name, base = FILE) => `${base} of the module ${name}`;
const KEY = 'check_commands';
// The kind of the rows that install what the checks need, and the setting of the run's
// repository that counts in their place: a command, not a module name.
const INSTALL = 'install';
const INSTALL_KEY = 'install_command';
// The most bytes of one check-commands.json: a module has a few rows.
const MAX_BYTES = 256 * 1024;
// The most characters of the first line of a finding: the fix.
const LINE = 100;
// The kinds that take the row of each module, each for the files of its tests. Another kind
// takes the row of one module.
const BY_TESTS = new Set(['targeted']);
// The kinds whose row may have tests that nothing but the verb reads.
const MAY_TEST = new Set(['full']);
// A placeholder of a command: {path} or {folder} with no $ directly before it. The schema of
// check-commands.json has the same pattern, and the code that fills a command reads it here.
const PLACEHOLDER = /(?<!\$)\{(?:path|folder)\}/g;
// The columns of the table ## Commands of a build plan and of a proposal.
const COMMAND_COLUMNS = ['Kind', 'Command', 'Test files', 'Result file', 'Result format',
  'Source'];

module.exports = (lib) => {
  const { Missing, cut, globs, moduleFolders, plainLine, readFile, schema, short } = lib;

  const loaded = new Map();
  // rowSchema returns the schema of the file base, check-commands.json or
  // change-commands.json, read once.
  const rowSchema = (base = FILE) => {
    if (!loaded.has(base)) loaded.set(base, schema.load(SCHEMAS, base.replace(/\.json$/, '')));
    return loaded.get(base);
  };
  // kinds returns the kinds of a row, in the order of the schema, which the verb prints, with
  // no install: no build plan has that kind.
  const kinds = () => rowSchema().schema.items.properties.kind.enum
    .filter((kind) => kind !== INSTALL);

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

  // testsRule returns what the Test files of a row of kind are: 'needed', 'optional' or 'none'.
  const testsRule = (kind) => (BY_TESTS.has(kind) ? 'needed' : MAY_TEST.has(kind) ? 'optional'
    : 'none');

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
  // "targeted and full have" from have, or "targeted takes" from take.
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

  // installSetting returns install_command of settings, the object software-factory, or
  // undefined. A value in another form exits 3 with the findings of the schema, as picks does.
  function installSetting(settings) {
    const findings = repositorySettings.check(settings, [INSTALL_KEY]);
    if (findings.length) throw new Missing(findings[0], findings.slice(1), true);
    return settings ? settings[INSTALL_KEY] : undefined;
  }

  // installOf returns the install command of a repository whose tracked files are files: the
  // setting, when given, else the first install row that applies of the one module of modules
  // that has such a row, else null. repository is the name of a further repository, undefined
  // for the run's repository, which alone takes the setting. Two modules or more with a row
  // that applies exit 3: the setting joins their commands in the run's repository, and only a
  // member can change the modules of a further one.
  function installOf({ modules, files, setting, repository }) {
    if (setting !== undefined) return setting;
    const offered = modules.flatMap(({ name, rows }) => {
      const row = rows.find((one) => one.kind === INSTALL && applies(one, files));
      return row ? [{ module: name, command: row.command }] : [];
    });
    if (offered.length < 2) return offered.length ? offered[0].command : null;
    const list = offered.map((one) => one.module);
    const count = (word) => (list.length === 2 ? word : String(list.length));
    if (repository === undefined) {
      throw new Missing(`Set harness.extensions.software-factory.${INSTALL_KEY} in qory.yaml to ` +
        'the install command.', [`${count('Two')} modules offer install commands: ` +
        `${names(list, 'and')}.`]);
    }
    throw new Missing(`Report to a member: ${count('two')} modules offer install commands for ` +
      `${cut(repository, 40)}.`, [`${names(list, 'and')} offer one each, and the setting in ` +
      'qory.yaml applies to the run\'s repository only.']);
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
  // pick out of qory.yaml.
  function choose(byKind, chosen, files) {
    const lines = [];
    const findings = [];
    for (const kind of kinds()) {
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
  // globs of tests, each in backticks, the result file, its format and the module, with none
  // for a member that the row lacks. The App address of serve is on the line after it.
  const lineText = ({ kind, module, row }) => [kind, row.command,
    row.tests ? row.tests.map((glob) => `\`${glob}\``).join(', ') : 'none',
    row.result ? row.result.file : 'none', row.result ? row.result.format : 'none',
    `module: ${module}`].join(' | ') + (row.address ? `\nApp address: ${row.address}` : '');

  // withInstall returns command, the full row of a module, as `<install> && <command>`, so that
  // the full suite installs what it needs first, as qory runs it in a fresh copy with sh -c.
  // With install null, the checkout has no install command, and it returns command.
  const withInstall = (command, install) => (install === null ? command
    : `${install} && ${command}`);

  // installsOf returns each install command that may come before the full row of a checkout
  // whose tracked files are files, with settings, the object software-factory: the one of
  // installOf. With files null, as in a push check, any install row may apply, so it returns
  // null, for none, and the setting or each install command that a module offers.
  function installsOf(modules, files, settings) {
    const setting = settings === undefined ? undefined : installSetting(settings);
    if (files !== null) return [installOf({ modules, files, setting })];
    const rows = modules.flatMap(({ rows: all }) => all.filter((row) => row.kind === INSTALL)
      .map((row) => row.command));
    return [null, ...new Set(setting === undefined ? rows : [setting])];
  }

  // offeredCommands returns { lines, findings } of the modules of plugin for the checkout whose
  // top folder is top, with the picks of settings, the object software-factory. The full row
  // has the install command of the checkout before it (withInstall). Two modules that offer an
  // install command, with no setting, leave the full row out with the finding of installOf. A
  // failed git ls-files exits 3.
  function offeredCommands({ plugin, env, top, settings, folder = '.' }) {
    const files = listed(git.ok(Missing, top, ['ls-files', '-z'],
      'Run commands in the checkout of the work', { env, raw: true }));
    const modules = moduleRows(plugin);
    const got = choose(offers(modules, files), picks(settings, folder), files);
    const full = got.lines.find((one) => one.kind === 'full');
    if (full) {
      const setting = settings === undefined ? undefined : installSetting(settings);
      try {
        const install = installOf({ modules, files, setting });
        full.row = { ...full.row, command: withInstall(full.row.command, install) };
      } catch (error) {
        if (!(error instanceof Missing)) throw error;
        got.lines.splice(got.lines.indexOf(full), 1);
        got.findings.push([error.message, ...error.more].join('\n'));
      }
    }
    return { lines: got.lines, findings: got.findings.map((one) => fileOf(one, folder)) };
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
  // check, and a check in a folder that is in no checkout, take a row of any when. The command
  // of full has the install command of the checkout before it, as offeredCommands prints it.
  // end --offline checks nothing here.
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
      const modules = moduleRows(context.plugin);
      context.moduleOffers.set(folder, { byKind: offers(modules, files),
        chosen: picks(settings === undefined ? {} : settings, folder), modules, files, settings });
    }
    const offered = context.moduleOffers.get(folder);
    if (kind === 'full' && !offered.installs) {
      offered.installs = installsOf(offered.modules, offered.files, offered.settings);
    }
    const { byKind, chosen, installs } = offered;
    const pick = Object.hasOwn(chosen, kind) ? chosen[kind] : undefined;
    const rows = (byKind.get(kind) || []).filter((one) => one.module === module &&
      (pick === undefined || pick === module)).flatMap((one) => (kind === 'full'
      ? installs.map((install) => withInstall(one.row.command, install)) : [one.row.command]));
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
    offeredCommands, lineText, moduleSource, checkoutFiles, isTop, sharedFile, placeholders,
    testsRule,
    testFiles, COMMAND_COLUMNS, PLACEHOLDER, moduleRows, applies, listed,
    CHANGE_FILE, fileLabel, INSTALL, installSetting, installOf,
    // The kinds whose row may have Test files, and the kinds whose command may have a
    // placeholder, each in words with a verb, as kindWords returns them.
    testKinds: (verb) => kindWords([...BY_TESTS, ...MAY_TEST], verb),
    pathKinds: (verb) => kindWords([...BY_TESTS], verb),
    // rowNumbers returns list, the numbers of rows, in words: "1 and 2", or "1, 2, and 3".
    rowNumbers: (list) => names(list.map(String), 'and'),
  };
};
