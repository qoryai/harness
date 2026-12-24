// The check of the files of one version of a type, which check, push and end run.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const {
  LINE, MAX_BYTES, Missing, Run, cut, inside, plural, readFile, short,
} = require('./base.cjs');
const { Context } = require('./context.cjs');

// allowed reports whether a file of that base name belongs to a version of def, a type of
// the registry: the main file, or a file that def.allowed accepts.
function allowed(def, name) {
  return def.allowed ? def.allowed(name) : name === def.main;
}

// draftFile returns the real path of file, a file given to check or push: never a link, which
// could point a push at any file of the machine, a file that exists, in a check under root,
// the artifact folder, or right in also, a folder that the check of points takes too, and no
// folder. It throws Missing with the fix for any other file.
function draftFile(mode, root, file, also = null) {
  let real;
  try {
    if (fs.lstatSync(file).isSymbolicLink()) {
      throw new Missing(`Name the file itself, not a link to it.\n${file} is a link.`);
    }
    real = fs.realpathSync(file);
  } catch (error) {
    if (error instanceof Missing) throw error;
    throw new Missing(`Name a file that exists.\n${file} does not exist.`);
  }
  if (mode === 'check' && !inside(real, root) && !(also && path.dirname(real) === also)) {
    throw new Missing(`Name a file under the artifact folder.\n${file} is not under ${root}.`);
  }
  if (!fs.statSync(real).isFile()) throw new Missing(`Name a file.\n${file} is not a file.`);
  return real;
}

// checkFiles checks the files given as a version of def, a type of the registry. plugin, when
// given, is the plugin folder, whose agent names the check of points refuses in a text. store
// is the folder of index.json and the versions, and view is that of Context. def.maxBytes, when
// set, replaces MAX_BYTES for the files of def. For a file that def.binary(name) accepts, such
// as a picture, the check reads no byte and checks no size: files maps its name to null.
// place is { workingFolder, inputs, clone, env }. workingFolder is the working folder of the
// check. inputs is the path of the run's inputs.json, from which Context.extensions reads the
// extensions. clone is the folder of push --clone, or none. env is the io.env of the verb,
// from which the check of a type reads the key shapes, as Context.env; a call without env, or
// with a null env, is a fault of the harness.
// place.reports, when set, is the real path of the folder of points.json of a review session,
// which the check of points takes, as lib/run-id.cjs (reviewPoints) reads it.
// place.due, when set, is a list of more findings, which follow those of the files.
// place.spawn, when set, replaces spawnSync for the calls of qory of the check, and
// place.walled replaces walled of lib/base.cjs, which reports whether the check runs inside
// the wall of a run.
function checkFiles(mode, root, def, given, home, plugin = null, store = root, view = null,
  place = {}) {
  const { type } = def;
  if (place.env === undefined || place.env === null) {
    throw new Error(`Fix the call of checkFiles for ${type}: give place.env, the io.env ` +
      'of the verb.');
  }
  const context = new Context(root, mode, home, store, view);
  context.plugin = plugin;
  context.workingFolder = place.workingFolder || null;
  context.inputs = place.inputs || null;
  context.spawn = place.spawn || null;
  context.walled = place.walled || null;
  context.clone = place.clone || null;
  context.env = place.env;
  const run = new Run(context);
  const files = new Map();
  const large = new Set();
  for (const file of given) {
    const real = draftFile(mode, root, file, type === 'points' ? place.reports || null : null);
    const name = path.basename(real);
    if (files.has(name)) {
      run.find(`Name each file once.\nTwo files are named ${name}.`);
      continue;
    }
    if (!allowed(def, name)) {
      // A name of up to 255 bytes is cut, so that each line stays at most 196 characters.
      run.find(`Remove ${short(name)} from the files.\nA ${type} version has no file ` +
        `${cut(name, 100)}.`);
      continue;
    }
    if (def.binary && def.binary(name)) {
      files.set(name, null);
      continue;
    }
    const size = fs.statSync(real).size;
    const most = def.maxBytes || MAX_BYTES;
    if (size > most) {
      run.find(`Cut ${short(name)} to at most ${most / 1024} KB.\n${cut(name, 100)} has ${size} ` +
        'bytes.');
      large.add(name);
      continue;
    }
    const raw = readFile(real, file);
    run.raw.set(name, raw);
    files.set(name, raw.replace(/\r\n/g, '\n'));
  }
  const mainFile = def.main;
  if (large.has(mainFile)) {
    // The finding of its size is the one finding about the main file.
  } else if (!def.mainOptional && !files.has(mainFile)) {
    run.find(`Add ${mainFile} to the files: a ${type} version has it.`);
  } else {
    def.check(run, files);
  }
  for (const finding of place.due || []) run.find(finding);
  const names = [...files.keys()].join(', ') || 'no file';
  const note = run.note ? `; ${run.note}` : '';
  // The count of the findings ends the line, and a cut of a long line keeps it: check exits 0
  // with findings, so the session reads them from this count.
  const count = `; ${plural(run.findings.length, 'finding')}.`;
  const last = `${cut(`Checked ${type} (${names}): ${run.checked.join(', ') || 'nothing'}${note}`,
    LINE - count.length)}${count}`;
  return { findings: run.findings, last, told: run.told };
}

module.exports = { allowed, checkFiles, draftFile };
