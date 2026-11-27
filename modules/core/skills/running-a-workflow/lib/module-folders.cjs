// The folders of the composed modules, where a module's other files are, the files that are no
// skill, agent or settings: qory composes them at $QORY_HARNESS_HOME/modules/<name>/. A session
// runs the checks script from the plugin folder of its runtime, which has the skills and agents
// of the modules and none of their other files. lib/registry.cjs adds moduleFolders to the
// library that a skill's workflow-checks.cjs gets.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// moduleFolders returns { name, folder } of each composed module, in the order of the names:
// - when plugin, the plugin folder, is a folder under modules/, as in a push check or in the
//   source of the harness, each folder beside it, plugin included;
// - else, when env sets QORY_HARNESS_HOME, each folder of $QORY_HARNESS_HOME/modules/;
// - else none.
// A link to a folder counts as a folder, because the home links each module to its source. A
// name that starts with a dot, an entry that is no folder, and a folder that cannot be read
// count as no module.
function moduleFolders(plugin, env = {}) {
  let parent = null;
  if (plugin && path.basename(path.dirname(plugin)) === 'modules') {
    parent = path.dirname(plugin);
  } else if (env.QORY_HARNESS_HOME) {
    parent = path.join(env.QORY_HARNESS_HOME, 'modules');
  }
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

module.exports = { moduleFolders };
