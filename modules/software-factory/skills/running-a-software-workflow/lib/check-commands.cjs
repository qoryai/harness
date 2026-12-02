// The check commands that the composed modules offer: the rows of check-commands.json at the
// top of each module, in the form of schemas/check-commands.schema.json, read from the folders
// that moduleFolders of core returns. The verb commands prints them for the build planner, and
// the check of ## Commands of a build plan and a proposal reads them for a Source of the form
// "module: <name>". A repository picks one module for a kind under
// harness.extensions.software-factory.check_commands of its qory.yaml.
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
const KEY = 'check_commands';
// The most bytes of one check-commands.json: a module has a few rows.
const MAX_BYTES = 256 * 1024;
// The most characters of the first line of a finding: the fix.
const LINE = 100;

module.exports = (lib) => {
  const { Missing, cut, globs, moduleFolders, parseJson, readFile, schema } = lib;

  const loaded = new Map();
  // rowSchema returns the schema of the file base, check-commands.json or
  // change-commands.json, read once.
  const rowSchema = (base = FILE) => {
    if (!loaded.has(base)) loaded.set(base, schema.load(SCHEMAS, base.replace(/\.json$/, '')));
    return loaded.get(base);
  };
  // kinds returns the kinds of a row, in the order of the schema, which the verb prints.
  const kinds = () => rowSchema().schema.items.properties.kind.enum;

  // fitted returns make(label), where label is the path of the file base of the module name,
  // with name cut so that the first line of the text keeps at most LINE characters. A line
  // that is longer for another reason keeps a name of 4 characters at least.
  function fitted(name, make, base = FILE) {
    const label = (shown) => `modules/${shown}/${base}`;
    const whole = make(label(name));
    const over = [...whole.split('\n')[0]].length - LINE;
    return over > 0 ? make(label(cut(name, Math.max(4, [...name].length - over)))) : whole;
  }

  // moduleRows returns { name, rows } of each module with a file base, check-commands.json
  // or change-commands.json, in the order of moduleFolders. A file that is no regular file,
  // has more than MAX_BYTES or breaks the schema of base exits 3, with each finding of the
  // schema.
  function moduleRows(plugin, base = FILE) {
    const found = [];
    for (const { name, folder } of moduleFolders(plugin)) {
      const file = path.join(folder, base);
      const label = `modules/${name}/${base}`;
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
      const data = parseJson(readFile(file, label), label);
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

  // picks returns the object check_commands of settings, the object software-factory, or {}.
  // A value in another form exits 3 with the findings of the schema, as limits of
  // lib/limits.cjs does for its key.
  function picks(settings) {
    const findings = repositorySettings.check(settings, [KEY]);
    if (findings.length) throw new Missing(findings[0], findings.slice(1), true);
    return (settings && settings[KEY]) || {};
  }

  // names returns the names of list, one module each, joined with word, such as "jest or
  // vitest", and with commas from three names on, such as "ava, jest, or vitest".
  const names = (list, word) => {
    if (list.length < 3) return list.join(` ${word} `);
    return `${list.slice(0, -1).join(', ')}, ${word} ${list[list.length - 1]}`;
  };

  // setting returns the words of the pick of kind in qory.yaml, with its whole path, as a
  // person writes it in qory.yaml.
  const setting = (kind) => `harness.extensions.software-factory.${KEY}.${kind} in qory.yaml`;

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
  // kind, are findings, the fix first. The line after the fix names the modules.
  function choose(byKind, chosen) {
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
      } else if (offered.length > 1) {
        findings.push(`${pickLine(kind, modules).line}\n${names(modules, 'and')} offer ` +
          `${kind} check commands.`);
      }
    }
    return { lines, findings };
  }

  // lineText returns the line of a command as the verb prints it, and the App address of serve
  // on the line after it.
  const lineText = ({ kind, module, row }) =>
    `${kind} | ${row.command} | ${row.result ? row.result.file : 'none'} | module: ${module}` +
    (row.address ? `\nApp address: ${row.address}` : '');

  // offeredCommands returns { lines, findings } of the modules of plugin for the checkout whose
  // top folder is top, with the picks of settings, the object software-factory. A failed
  // git ls-files exits 3.
  function offeredCommands({ plugin, env, top, settings }) {
    const files = listed(git.ok(Missing, top, ['ls-files', '-z'],
      'Run commands in the checkout of the work', { env, raw: true }));
    return choose(offers(moduleRows(plugin), files), picks(settings));
  }

  // moduleSource returns null when module offers command for kind, as offers reads the files of
  // the checkout of the check, or why not. A pick of another module for kind counts: the
  // module of a pick is the one that offers kind. A push check, and a check in a folder that
  // is in no checkout, take a row of any when. end --offline checks nothing here.
  // shortcut: a push check has no checkout, so a row of any when counts there; replace it when
  // qory gives the push check the list of files.
  // locked is the targeted command of the module followed by the folder of the locked checks.
  function moduleSource(context, kind, module, command) {
    // end --offline runs no program and reads no variable but HOME, so it checks no such
    // Source: the push check of the version checked it.
    if (context.offline) return null;
    if (!context.moduleOffers) {
      const files = context.mode === 'check' && context.workingFolder
        ? trackedFiles(context.workingFolder, context.env) : null;
      const settings = context.extensions()['software-factory'];
      context.moduleOffers = { byKind: offers(moduleRows(context.plugin), files),
        chosen: picks(settings === undefined ? {} : settings) };
    }
    const { byKind, chosen } = context.moduleOffers;
    const base = kind === 'locked' ? 'targeted' : kind;
    const pick = Object.hasOwn(chosen, base) ? chosen[base] : undefined;
    const rows = byKind.get(base).filter((one) => one.module === module &&
      (pick === undefined || pick === module)).map((one) => one.row.command);
    const fits = (offered) => (kind === 'locked'
      ? command.startsWith(`${offered} `) && command.length > offered.length + 1
      : command === offered);
    if (rows.some(fits)) return null;
    if (pick !== undefined && pick !== module) {
      return `${setting(base)} picks ${cut(pick, 40)}`;
    }
    if (!rows.length) {
      return `module ${cut(module, 40)} offers no ${base} command for this checkout`;
    }
    return kind === 'locked'
      ? `the command is not the targeted command of ${cut(module, 40)} followed by a folder`
      : `module ${cut(module, 40)} offers another ${kind} command`;
  }

  return { offeredCommands, lineText, moduleSource, moduleRows, applies, listed, CHANGE_FILE };
};
