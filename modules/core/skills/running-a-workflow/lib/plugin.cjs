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

// The most folders above the plugin folder that pluginHome tries.
const HOME_LEVELS = 6;

// pluginHome returns the harness home of plugin, a plugin folder, or null. plugin is the folder
// that pluginFolder takes from the path that started the script, so it is in the home that qory
// composed for the session. pluginHome tries plugin, then each folder above it, up to
// HOME_LEVELS of them. It takes path.dirname of the path, with no realpath, because qory links
// each module and skill of a home to its source, and the real path of the source is in no home.
// The first folder that holds modules as a folder, not a link, with
// modules/core/qory-module.yaml a regular file, is the home: <home>/modules/<module>,
// <home>/claude/plugin, <home>/codex and the plugin folder below <home>/copilot all find it. The
// module links below modules count, so qory-module.yaml is read through the link of core.
// pluginHome reads no variable, such as QORY_HARNESS_HOME, and nothing in the working folder.
function pluginHome(plugin) {
  let folder = plugin;
  for (let level = 0; level <= HOME_LEVELS; level += 1) {
    if (isHome(folder)) return folder;
    const parent = path.dirname(folder);
    if (parent === folder) return null;
    folder = parent;
  }
  return null;
}

// isHome returns whether folder holds modules as a folder, not a link, and
// modules/core/qory-module.yaml as a regular file. statSync follows links on purpose: qory
// links each module of a home to its source, so a link to a regular file counts.
function isHome(folder) {
  try {
    return fs.lstatSync(path.join(folder, 'modules')).isDirectory() &&
      fs.statSync(path.join(folder, 'modules', 'core', 'qory-module.yaml')).isFile();
  } catch {
    return false;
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
