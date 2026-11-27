// The plugin folder, where agents/ and skills/ are, and the folders beside it.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// pluginFolder returns the plugin folder, where agents/ and skills/ are, from the path that
// started the script: <plugin>/skills/running-a-workflow/checks.cjs. It keeps that path as it
// is, because the compose writes this script there as a link to the module's source, and
// __dirname is the real path of the source, in a module without the other modules' agents.
const pluginFolder = (script) => path.resolve(path.dirname(path.resolve(script)), '..', '..');

// pluginFolders returns the plugin folder, then each folder beside it by name, so that a
// script started from <home>/modules/<module>/ also reads the agents of the other modules.
function pluginFolders(plugin) {
  const folders = [plugin];
  try {
    const parent = path.dirname(plugin);
    for (const entry of fs.readdirSync(parent).sort()) folders.push(path.join(parent, entry));
  } catch {
    // Only the plugin folder.
  }
  return folders;
}

// pluginHome returns the harness home of plugin, a plugin folder, in a layout that qory
// composes, or null. A module of the home, <home>/modules/<module>, and the plugin of a
// runtime, <home>/<runtime>/plugin, have a home, which must hold the folder modules, as every
// home that qory composes does. Any other layout, such as <home>/skills, has none.
function pluginHome(plugin) {
  const parent = path.dirname(plugin);
  if (path.basename(parent) !== 'modules' && path.basename(plugin) !== 'plugin') return null;
  const home = path.dirname(parent);
  try {
    return fs.lstatSync(path.join(home, 'modules')).isDirectory() ? home : null;
  } catch {
    return null;
  }
}

// agentNames returns the names of the agents of the folders that pluginFolders returns.
function agentNames(plugin) {
  const names = new Set();
  for (const folder of pluginFolders(plugin)) {
    try {
      for (const entry of fs.readdirSync(path.join(folder, 'agents'))) {
        const match = /^([a-z0-9][a-z0-9-]{0,63})\.md$/.exec(entry);
        if (match) names.add(match[1]);
      }
    } catch {
      // A folder with no agents.
    }
  }
  return names;
}

module.exports = {
  pluginFolder, pluginFolders, pluginHome, agentNames,
};
