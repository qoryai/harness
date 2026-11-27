// The folders of the composed modules, where a module's other files are, the files that are no
// skill, agent or settings: qory composes them at $QORY_HARNESS_HOME/modules/<name>/. A session
// runs the checks script from the plugin folder of its runtime, which has the skills and agents
// of the modules and none of their other files. lib/registry.cjs adds moduleFolders to the
// library that a skill's workflow-checks.cjs gets.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// moduleHome returns the folder that holds the composed modules, or null:
// - when plugin, the plugin folder, is a folder under modules/, as in a push check or in the
//   source of the harness, the folder of plugin;
// - else, when env sets QORY_HARNESS_HOME, $QORY_HARNESS_HOME/modules;
// - else null.
function moduleHome(plugin, env = {}) {
  if (plugin && path.basename(path.dirname(plugin)) === 'modules') return path.dirname(plugin);
  if (env.QORY_HARNESS_HOME) return path.join(env.QORY_HARNESS_HOME, 'modules');
  return null;
}

// moduleFolders returns { name, folder } of each composed module, in the order of the names:
// each folder of moduleHome, plugin included when it is under modules/, and none when
// moduleHome is null.
function moduleFolders(plugin, env = {}) {
  return foldersIn(moduleHome(plugin, env));
}

// foldersIn returns { name, folder } of each module folder in parent, a modules folder, in the
// order of the names, and none when parent is null. A link to a folder counts as a folder,
// because the home links each module to its source, or holds a copy of it. A name that starts
// with a dot, an entry that is no folder, and a folder that cannot be read count as no module.
function foldersIn(parent) {
  if (!parent) return [];
  let names;
  try {
    names = fs.readdirSync(parent).sort();
  } catch {
    return [];
  }
  return names.filter((name) => !name.startsWith('.'))
    .map((name) => ({ name, folder: path.join(parent, name) }))
    .filter(({ folder }) => {
      try {
        return fs.statSync(folder).isDirectory();
      } catch {
        return false;
      }
    });
}

module.exports = { moduleFolders, foldersIn };
