// The module folders of a checkout of this repository. A module is a folder right under
// modules/, or a deeper folder with a qory-module.yaml, such as a technology module of a
// factory at modules/software-factory/technologies/<name>. qory composes each module at
// <home>/modules/<name>, by the name in its manifest, wherever this repository keeps it. The
// rules of scripts/check.sh, the scripts that they run and the tests read the modules here.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// nameOf returns the name key of the qory-module.yaml in folder, or null when the folder has
// no manifest or the manifest has no name.
function nameOf(folder) {
  let text;
  try {
    text = fs.readFileSync(path.join(folder, 'qory-module.yaml'), 'utf8');
  } catch {
    return null;
  }
  const found = /^name:[ \t]*['"]?([a-z0-9][a-z0-9-]*)/m.exec(text);
  return found ? found[1] : null;
}

// moduleDirs returns { name, folder } of each module under modules, the modules folder of a
// checkout: each folder right under it, named by its manifest or else by the folder, and each
// deeper folder whose manifest has a name. A folder comes before the folders inside it, and
// the folders of one level are in the order of their names. A name that starts with a dot and
// an entry that is no folder count as no module. A link to a folder right under modules counts
// as a folder, as a composed home links each module; a deeper link is not followed.
function moduleDirs(modules) {
  const found = [];
  const isFolder = (full) => {
    try {
      return fs.statSync(full).isDirectory();
    } catch {
      return false;
    }
  };
  const walk = (dir, top) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const names = entries.filter((one) => !one.name.startsWith('.') && (one.isDirectory() ||
      (top && one.isSymbolicLink() && isFolder(path.join(dir, one.name)))))
      .map((one) => one.name).sort();
    for (const entry of names) {
      const folder = path.join(dir, entry);
      const name = nameOf(folder);
      if (top || name) found.push({ name: name || entry, folder });
      walk(folder, false);
    }
  };
  walk(modules, true);
  return found;
}

module.exports = { moduleDirs };
