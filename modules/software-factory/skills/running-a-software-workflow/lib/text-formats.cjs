// The text formats of the translation files of the kind "a text that the product shows". A
// format is a .cjs file of the folder text-formats of a module of the harness, which
// moduleFiles of core lists only when core's trusted-checks.json has the hash of the folder: a
// format is code that judges a change, so only the stack's modules add one, and a module of the
// repository adds none. The file exports:
// - id: lower-case letters, digits and hyphens, the name of the format in short-path.json;
// - form: the words of a finding for a file of the format, such as "a JSON object";
// - parse(text, helpers): { value }, an object of the entries of the file, or { problem }, why
//   text is no file of the format;
// - layout(text, helpers): text with each entry text replaced by one mark, so that two layouts
//   are the same only when the rest of the file is.
// helpers are { layout, jsonLayout, cut, load, MAX_FILE }: layout and jsonLayout of
// lib/layout.cjs, cut of lib, load(name), the exports of a package of qory.parsers_path, and
// MAX_FILE of lib/proof-parsers.cjs, the most bytes of a file that such a package reads. A format
// calls load only when it reads a file, so that a proof with no such file needs no package.
'use strict';

const path = require('node:path');

const { layout, jsonLayout } = require('./layout.cjs');
const proofParsers = require('./proof-parsers.cjs');

const FOLDER = 'text-formats';
// The formats of each list of files that moduleFiles returns.
const LOADED = new Map();

module.exports = (lib) => {
  const { Missing, cut, moduleFiles } = lib;
  const parsers = proofParsers(lib);
  const helpers = { layout, jsonLayout, cut, MAX_FILE: proofParsers.MAX_FILE };

  // loader returns the load of the helpers for one proof, with env and given as folders of
  // lib/proof-parsers.cjs takes them. A package that the folder lacks throws an Error with lack,
  // as packageLack returns it.
  const loader = (env, given) => (name) => {
    const { dir } = parsers.folders(env, given);
    const lack = parsers.packageLack(dir, [name]);
    if (lack) throw Object.assign(new Error(lack.cause), { lack });
    return require(path.join(dir, name));
  };

  // formats returns a Map of the text formats of the composed modules of pluginFolder by id, each
  // { id, form, parse(text, load), layout(text, load) }, with load from loader.
  // trusted is the list of hashes that moduleFiles takes, by default core's. Two formats with
  // one id throw a Missing with the fix.
  function formats(pluginFolder, trusted) {
    const files = moduleFiles(pluginFolder, FOLDER, trusted);
    const key = JSON.stringify(files);
    if (LOADED.has(key)) return LOADED.get(key);
    const got = new Map();
    const owners = new Map();
    for (const { module, name, file } of files) {
      const format = require(file);
      const other = owners.get(format.id);
      if (other) {
        throw new Missing(`Remove ${FOLDER}/${name}.cjs from the module ${module}, or ` +
          `${FOLDER}/${other.name}.cjs from the module ${other.module}.`,
        [`Both formats have the id "${format.id}".`]);
      }
      owners.set(format.id, { module, name });
      got.set(format.id, Object.freeze({
        id: format.id,
        form: format.form,
        parse: (text, load) => format.parse(text, { ...helpers, load }),
        layout: (text, load) => format.layout(text, { ...helpers, load }),
      }));
    }
    LOADED.set(key, got);
    return got;
  }

  return { formats, loader };
};
