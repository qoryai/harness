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

// The most folders above the start folder that pluginHome tries on each walk.
const HOME_LEVELS = 6;

// The file beside skills/ in the Codex home of a walled run, where qory copies the skills out
// of the harness home: the absolute path of the harness home and a line break.
const HOME_FILE = 'qory-harness-home';
// The most bytes of HOME_FILE that pluginHome reads.
const HOME_FILE_BYTES = 4096;

// pluginHome returns the harness home of plugin, the plugin folder that pluginFolder takes
// from the path that started the script, or null. It walks up from two starts, and the first
// home wins:
// 1. plugin itself, with no realpath, which finds the home from <home>/claude/plugin,
//    <home>/codex, the plugin folder below <home>/copilot and <home>/modules/<module>, where
//    the start of a push check and of the tool guard is: modules/<module> is a copy of the
//    module or a link to its source, which is in no home. For a source that qory clones,
//    with no path, the link leads to the folder of the clone, which has .git.
// 2. The real path of plugin/skills/running-a-workflow, the skill of this script, which every
//    runtime has: the skills of .agents/skills in the checkout are links to <home>/skills, and
//    .claude/skills and .gemini/skills are links to a folder of the home. The plugin folder
//    of that path is the start.
// A walk tries the start and up to HOME_LEVELS folders above it. A .git entry in a real folder
// ends the walk, so a walk never goes up out of a checkout. The first folder that isHome accepts
// is the home. A folder with HOME_FILE ends the search: its path is the home if isHome
// accepts it, else there is none. pluginHome reads no variable, such as QORY_HARNESS_HOME,
// and nothing in the working folder.
function pluginHome(plugin) {
  const starts = [plugin];
  try {
    const skill = fs.realpathSync(path.join(plugin, 'skills', 'running-a-workflow'));
    const start = path.dirname(path.dirname(skill));
    if (start !== plugin) starts.push(start);
  } catch {
    // No skill folder: the walk from plugin alone.
  }
  for (const start of starts) {
    const found = walk(start);
    if (found) return found.home;
  }
  return null;
}

// walk returns { home } for the first home from start, with home null when a HOME_FILE
// leads to no home, or null when the walk finds none. A folder that is a link, such as
// <home>/modules/<module> linked to the clone of a source, goes on past its .git.
function walk(start) {
  let folder = start;
  for (let level = 0; level <= HOME_LEVELS; level += 1) {
    if (holds(folder, '.git') && !isLink(folder)) return null;
    if (isHome(folder)) return { home: folder };
    if (holds(folder, HOME_FILE)) return { home: homeFile(path.join(folder, HOME_FILE)) };
    const parent = path.dirname(folder);
    if (parent === folder) return null;
    folder = parent;
  }
  return null;
}

// homeFile returns the path that file has, a HOME_FILE, when file is a regular file, not a
// link, of at most HOME_FILE_BYTES with an absolute path and at most one line break at the
// end, and that path is a home. Else it returns null.
function homeFile(file) {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > HOME_FILE_BYTES) return null;
    const text = fs.readFileSync(file, 'utf8');
    const home = text.endsWith('\n') ? text.slice(0, -1) : text;
    return path.isAbsolute(home) && isHome(home) ? home : null;
  } catch {
    return null;
  }
}

// isLink returns whether folder is a link.
function isLink(folder) {
  try {
    return fs.lstatSync(folder).isSymbolicLink();
  } catch {
    return false;
  }
}

// holds returns whether folder has an entry name of any type, a link included.
function holds(folder, name) {
  try {
    fs.lstatSync(path.join(folder, name));
    return true;
  } catch {
    return false;
  }
}

// The names of the configuration file of qory, which a harness source or a fork has, and qory
// writes in no home.
const CONFIG_FILES = ['qory.yaml', 'harness.yaml'];

// isHome returns whether folder holds modules as a folder, not a link, and
// modules/core/qory-module.yaml as a regular file, and has no file of CONFIG_FILES. The read of
// qory-module.yaml follows the link that qory makes at modules/core to the module's source,
// as any read of a path below a link does.
function isHome(folder) {
  try {
    return fs.lstatSync(path.join(folder, 'modules')).isDirectory() &&
      fs.statSync(path.join(folder, 'modules', 'core', 'qory-module.yaml')).isFile() &&
      !CONFIG_FILES.some((name) => holds(folder, name));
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
