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
// helpers are { layout, jsonLayout, cut }: layout and jsonLayout of lib/layout.cjs, and cut of
// lib.
'use strict';

const { layout, jsonLayout } = require('./layout.cjs');

const FOLDER = 'text-formats';
const ID = /^[a-z][a-z0-9-]*$/;
// The formats of each list of files that moduleFiles returns.
const LOADED = new Map();

module.exports = (lib) => {
  const { Missing, cut, moduleFiles } = lib;
  const helpers = Object.freeze({ layout, jsonLayout, cut });

  // shapeWhy returns why format, the exports of a file, is no text format, or null.
  function shapeWhy(format) {
    if (!format || typeof format.id !== 'string' || !ID.test(format.id)) {
      return 'id is no text of lower-case letters, digits and hyphens';
    }
    if (typeof format.form !== 'string' || !format.form) return 'form is no text';
    if (typeof format.parse !== 'function') return 'parse is no function';
    if (typeof format.layout !== 'function') return 'layout is no function';
    return null;
  }

  // formats returns a Map of the text formats of the composed modules of pluginFolder by id.
  // trusted is the list of hashes that moduleFiles takes, by default core's. A file that exports
  // no format, and two formats with one id, throw a Missing with the fix.
  function formats(pluginFolder, trusted) {
    const files = moduleFiles(pluginFolder, FOLDER, trusted);
    const key = JSON.stringify(files);
    if (LOADED.has(key)) return LOADED.get(key);
    const got = new Map();
    const owners = new Map();
    for (const { module, name, file } of files) {
      const format = require(file);
      const why = shapeWhy(format);
      if (why) {
        throw new Missing(`Fix ${FOLDER}/${name}.cjs of the module ${module}: export id, form, ` +
          'parse and layout.', [`${why}.`]);
      }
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
        parse: (text) => format.parse(text, helpers),
        layout: (text) => format.layout(text, helpers),
      }));
    }
    LOADED.set(key, got);
    return got;
  }

  return { formats };
};
