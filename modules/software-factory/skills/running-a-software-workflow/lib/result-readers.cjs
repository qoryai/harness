// The readers of result files, by format: the format of a result file, as check-commands.json
// states it, picks the reader that judge of lib/runner.cjs reads the file with. A module ships
// the reader of a format as result-readers/<format>.cjs at the top of its folder, beside its
// check-commands.json; the file base is the format, of lower-case letters, digits and hyphens.
// readersOf finds the readers of the composed modules, in the folders that moduleFolders of
// core returns. Each reader exports name, the name of the format in a finding; empty, the
// words for a file in which counts finds no result; failureSkipsFile, true when a failure can
// skip the other tests of its file, as vitest does after a beforeAll throws; and counts(text),
// which returns null for such a file, else { tests, failed, skipped, failures, cases, mismatch
// }: failures has { name, file, classname, key, message } of each failed test, cases has
// { key, state, file, classname } of each test, state being passed, failed or skipped, and
// mismatch is null or the words of a fault of the file, which makes the run red. key tells
// one test from another, the same in every run. file and classname are null, and message is
// '', where the format records none. A failure with no file runs again alone only by a rerun
// template, and a probe of a check under a {folder} row proves nothing with a case of no file.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const FOLDER = 'result-readers';
// A format: the schemas of check-commands.json and of a lock have the same pattern.
const FORMAT = /^[a-z0-9][a-z0-9-]{0,39}$/;
// The most characters of the first line of a finding: the fix.
const LINE = 100;

module.exports = (lib) => {
  const { Missing, moduleFolders } = lib;
  const loaded = new Map();

  // load returns the reader of file, the result-readers/<format>.cjs of the module name, or
  // exits 3 when the file lacks one of its exports.
  function load(file, format, name) {
    const reader = require(file);
    if (!reader || typeof reader.name !== 'string' || typeof reader.empty !== 'string' ||
      typeof reader.counts !== 'function') {
      throw new Missing(`Fix ${FOLDER}/${format}.cjs of the module ${name}: export name, ` +
        'empty and counts.', ['name and empty are texts, and counts is a function.']);
    }
    return Object.freeze({ name: reader.name, empty: reader.empty, counts: reader.counts,
      failureSkipsFile: reader.failureSkipsFile === true });
  }

  // readersOf returns { formats, readerOf } of the composed modules of plugin, the plugin
  // folder: formats lists the formats with a reader, sorted, and readerOf(format) returns the
  // reader of format, or null. Two modules that ship one format exit 3 with both names.
  function readersOf(plugin) {
    const folders = moduleFolders(plugin);
    const id = JSON.stringify(folders);
    if (loaded.has(id)) return loaded.get(id);
    const found = new Map();
    for (const { name, folder } of folders) {
      let entries;
      try {
        entries = fs.readdirSync(path.join(folder, FOLDER), { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        const format = entry.name.replace(/\.cjs$/, '');
        if (!entry.isFile() || format === entry.name || !FORMAT.test(format)) continue;
        const other = found.get(format);
        if (other) {
          throw new Missing(`Remove ${FOLDER}/${format}.cjs from the module ${other.name} or ` +
            `the module ${name}.`, [`Both modules ship a reader of the format ${format}.`]);
        }
        found.set(format, { name, file: path.join(folder, FOLDER, entry.name) });
      }
    }
    const readers = new Map([...found].sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([format, { name, file }]) => [format, load(file, format, name)]));
    const got = Object.freeze({ formats: Object.freeze([...readers.keys()]),
      readerOf: (format) => readers.get(format) || null });
    loaded.set(id, got);
    return got;
  }

  // noReader returns the finding of a format that no composed module reads, shown as the
  // words of it, such as "tap" in quotes, with formats the formats of the composed modules:
  // the fix, which starts with start, such as "Set the Result format of targeted in
  // build-plan.md to", and names the formats when the line keeps at most LINE characters,
  // else on the next line.
  function noReader(start, shown, formats) {
    const cause = `The harness has no reader for ${shown}.`;
    if (!formats.length) {
      return `Add a module that reads ${shown} results to the harness stack.\n${cause}`;
    }
    const list = formats.length === 1 ? formats[0]
      : `${formats.slice(0, -1).join(', ')} or ${formats[formats.length - 1]}`;
    const full = `${start} ${list}.`;
    if ([...full].length <= LINE) return `${full}\n${cause}`;
    return `${start} a format that a module reads.\nThe formats are ${list}. ${cause}`;
  }

  return { readersOf, noReader };
};
