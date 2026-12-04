// The module folders of a checkout of this repository. A module is a folder right under
// modules/, or a deeper folder with a qory-module.yaml, such as a technology module of a
// factory at modules/software-factory/technologies/<name>. qory composes each module at
// <home>/modules/<name>, by the name in its manifest, wherever this repository keeps it. The
// rules of scripts/check.sh, the scripts that they run and the tests read the modules here.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// nameOf returns the name key of the qory-module.yaml in folder, or null when the folder has
// no manifest or the manifest has no name. owner in lib/registry.cjs of running-a-workflow
// reads the name with the same pattern; it runs in a harness home, which has no scripts/.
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
// checkout: each folder right under it, and each deeper folder with a qory-module.yaml. A
// module has the name in its manifest, or else the name of its folder. A folder comes before
// the folders inside it, and the folders of one level are in the order of their names. A name
// that starts with a dot, a link and an entry that is no folder count as no module. It throws
// when two modules have one name, because qory composes each name once.
function moduleDirs(modules) {
  const found = [];
  const walk = (dir, top) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const names = entries.filter((one) => !one.name.startsWith('.') && one.isDirectory())
      .map((one) => one.name).sort();
    for (const entry of names) {
      const folder = path.join(dir, entry);
      if (top || fs.existsSync(path.join(folder, 'qory-module.yaml'))) {
        found.push({ name: nameOf(folder) || entry, folder });
      }
      walk(folder, false);
    }
  };
  walk(modules, true);
  const seen = new Map();
  const shown = (folder) => path.relative(path.dirname(modules), folder);
  for (const { name, folder } of found) {
    if (seen.has(name)) {
      throw new Error(`Rename one of the two modules named ${name}.\n` +
        `They are ${shown(seen.get(name))} and ${shown(folder)}.`);
    }
    seen.set(name, folder);
  }
  return found;
}

module.exports = { moduleDirs };
