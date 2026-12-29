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

// The most folders above the start folder that pluginHome tries.
const HOME_LEVELS = 6;

// The file that qory writes beside skills/ in a plugin folder whose skills are a copy outside
// the harness home, such as the Codex home of a walled run: one line with the absolute path
// of the home. In a walled run it is bound read-only, so the session can neither change nor
// replace it.
const POINTER = 'qory-harness-home';
// The most bytes of a POINTER file: a path of at most 4096 bytes and its line break.
const MAX_POINTER = 4097;

// pluginHome returns the harness home of plugin, the plugin folder that pluginFolder takes
// from the path that started the script, or null. It walks up one path, with no second start:
// - When the real path of plugin/skills/running-a-workflow, the skill folder of this script,
//   lies in another plugin folder than the real path of plugin, the walk starts from that
//   other plugin folder. Each skill in .agents/skills of the checkout is a link to
//   <home>/skills, and .claude/skills and .gemini/skills are links to a folder of the home,
//   so that walk is in the home. It takes the real path of the folder, not of checks.cjs: in
//   a home with linked modules, the file is a link into the module's source, and the folder
//   is real in the home.
// - Else the walk starts from plugin as it was started, such as <home>/claude/plugin,
//   <home>/codex, the plugin folder below <home>/copilot, or <home>/modules/<module>, where a
//   push check and the tool guard start. modules/<module> is a copy of the module or a link
//   to its source. When plugin is no link and has an entry POINTER, the home is the folder
//   that pointerHome reads in it, and the walk does not try plugin: it starts from the
//   folder above plugin, and a home that it finds must be that same folder. A POINTER
//   that pointerHome rejects, or a home above that is another folder, gives null, never a
//   walk alone, so a module file planted at plugin or above it cannot choose the home. As the
//   walk reads nothing in a link, the POINTER of a linked module is not read.
// The walk tries the start and up to HOME_LEVELS folders above it. It skips a folder that is
// a link, such as a linked module, and reads nothing in it. A real folder with a .git entry
// ends the walk, so it never goes up out of a checkout. The first folder that isHome accepts
// is the home; when the walk finds none, there is none. pluginHome reads no variable, such
// as QORY_HARNESS_HOME. A session can still change what the walk reads: a skill link in the
// checkout, or the root of a plugin folder of copied skills that has no POINTER. The checks
// that a session starts are no boundary against it.
function pluginHome(plugin) {
  let real = null;
  let started = null;
  try {
    const skill = fs.realpathSync(path.join(plugin, 'skills', 'running-a-workflow'));
    real = path.dirname(path.dirname(skill));
    started = fs.realpathSync(plugin);
  } catch {
    // No skill folder: the walk from plugin.
  }
  if (real && started && real !== started) return walk(real);
  if (isLink(plugin) || !holds(plugin, POINTER)) return walk(plugin);
  const home = pointerHome(path.join(plugin, POINTER));
  if (home === null) return null;
  const above = walk(path.dirname(path.resolve(plugin)));
  return above === null || sameFolder(above, home) ? home : null;
}

// pointerHome returns the path in file, a POINTER file, or null. The file must be a regular
// file, not a link, of at most MAX_POINTER bytes, with one line that ends in one line break,
// and that line an absolute path with no carriage return, of a folder that is no link, as the
// walk skips links, and that isHome accepts. The open follows no link and does not wait on a
// pipe, and the checks and the read use the file that the open got.
function pointerHome(file) {
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW |
      fs.constants.O_NONBLOCK);
  } catch {
    return null;
  }
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_POINTER) return null;
    const buffer = Buffer.alloc(MAX_POINTER + 1);
    const length = fs.readSync(fd, buffer, 0, buffer.length, 0);
    if (length > MAX_POINTER) return null;
    const match = /^([^\n\r\0]+)\n$/.exec(buffer.toString('utf8', 0, length));
    const home = match ? match[1] : null;
    return home && path.isAbsolute(home) && !isLink(home) && isHome(home) ? home : null;
  } catch {
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

// sameFolder returns whether a and b have one real path.
function sameFolder(a, b) {
  try {
    return fs.realpathSync(a) === fs.realpathSync(b);
  } catch {
    return false;
  }
}

// walk returns the first home from start, or null when the walk finds none.
function walk(start) {
  let folder = start;
  for (let level = 0; level <= HOME_LEVELS; level += 1) {
    if (!isLink(folder)) {
      if (holds(folder, '.git')) return null;
      if (isHome(folder)) return folder;
    }
    const parent = path.dirname(folder);
    if (parent === folder) return null;
    folder = parent;
  }
  return null;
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

// agentFolders returns the folders whose agents/ and skills/ a check of plugin reads, of
// folders, those that the caller has for plugin:
// - folders, when plugin has an <agent>.md or no harness home.
// - Else also the folder of each module of the home, which has the <agent>.md of its agents:
//   on Codex, <home>/codex has an <agent>.toml.
// - The home and the folder of each module of it alone, when plugin lies outside the home, such
//   as .agents of the checkout: the session can write beside it.
function agentFolders(plugin, folders) {
  const home = pluginHome(plugin);
  if (!home) return folders;
  const modules = pluginFolders(path.join(home, 'modules', 'core'));
  if (!contains(home, plugin)) return [home, ...modules];
  return namesIn([plugin]).size ? folders : [...folders, ...modules];
}

// contains returns whether plugin lies in home, by its path or by its real path.
function contains(home, plugin) {
  if (path.resolve(plugin).startsWith(`${path.resolve(home)}${path.sep}`)) return true;
  try {
    return fs.realpathSync(plugin).startsWith(`${fs.realpathSync(home)}${path.sep}`);
  } catch {
    return false;
  }
}

// agentNames returns the names of the agents that a check of plugin reads, as agentFolders
// finds them from plugin and the folders beside it.
function agentNames(plugin) {
  return namesIn(agentFolders(plugin, pluginFolders(plugin)));
}

// namesIn returns the names of the agents of folders.
function namesIn(folders) {
  const names = new Set();
  for (const folder of folders) {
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

// The path of an agent's file at the end of text or before a comma.
const AGENT_PATH = /\/[^,\n]*?\/agents\/([a-z0-9][a-z0-9-]{0,63})\.md(?=,|$)/g;

// agentPathsToNames returns text with the name of each agent in place of the path of its file,
// <home>/agents/<agent>.md: in the session of a member, qory writes a reference to an agent as
// that path. Any other path stays.
function agentPathsToNames(plugin, text) {
  return text.replace(AGENT_PATH, (file, name) => {
    const home = pluginHome(plugin);
    return home && fs.existsSync(file) && sameFolder(path.dirname(path.dirname(file)), home)
      ? name : file;
  });
}

module.exports = {
  pluginFolder, pluginFolders, pluginHome, agentFolders, agentNames, agentPathsToNames,
};
