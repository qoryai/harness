// The files of the harness that rule a step of the build ledger: the SKILL.md of its skill and
// the agent file of each role that the step starts. step begin hashes them after the files that
// the session lists, so a change to the skill or to an agent runs the step again. The session
// cannot name them itself: they are in the harness home, outside the folders that a runtime
// lets it read.
//
// The skill and the agents are in the plugin folder that the session starts the script from,
// and from <home>/modules/<module> also in the modules beside it. The plugin folder holds the
// agents/ of one runtime, such as <home>/claude/plugin, the Codex home, <home>/opencode or the
// .gemini of the checkout, so the lookup tries there each file name end of AGENT_FILES. The
// .agents of the checkout is the plugin folder of each runtime that reads .agents/skills, and
// its other folders are the target's: from there the lookup reads the agents of those runtimes
// in the harness home, in the order of AGENT_FILES.
//
// A step of this module takes the skill of its workflow, workflow-<workflow>, the name that qory
// gives a workflow's skill, and the roles of STEP_ROLES. A step of any other kind, such as
// script, takes its skill and roles from STEP_ROLES_FILE at the top of the folder of the module
// that runs it, as qory composes it at <home>/modules/<module>: an object from the kind to
// { skill, roles }, such as {"script": {"skill": "<skill>", "roles": ["<role>"]}}, where the
// agent of each role is the one that roles.json binds. qory reads no such file. The first
// module by name whose file has the kind counts.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { ROLES } = require('./blocked-criterion.cjs');

// The roles of each kind of step of this module. A revert starts no agent, and its one file,
// the ledger, differs each time, so it takes no skill either: null.
const STEP_ROLES = {
  plan: ['planner'],
  checks: ['check-writer'],
  deliverable: ['developer', 'debugger'],
  fix: ['developer', 'debugger'],
  'small-change': ['developer'],
  revert: null,
};
const STEP_ROLES_FILE = 'step-roles.json';
// The largest STEP_ROLES_FILE that the lookup reads, in bytes.
const MAX_BYTES = 64 * 1024;

// Where qory writes the agent files of each runtime that has agents, as the package
// internal/render/<runtime> of qory writes them: the folder below the harness home, the end of
// each file name, and whether the runtime reads the skills of .agents/skills in the checkout.
// Amp and a runtime of the AGENTS.md convention have no agents. A new runtime is a new row.
const AGENT_FILES = [
  { folder: 'claude/agents', end: '.md', shared: false },
  { folder: 'codex/agents', end: '.toml', shared: true },
  { folder: 'copilot/agents', end: '.agent.md', shared: true },
  { folder: 'cursor/agents', end: '.md', shared: true },
  { folder: 'gemini/agents', end: '.md', shared: false },
  { folder: 'goose/agents', end: '.md', shared: true },
  { folder: 'opencode/agents', end: '.md', shared: true },
];
// The ends of the file names of AGENT_FILES, each once.
const ENDS = [...new Set(AGENT_FILES.map((one) => one.end))];
// The plugin folder in the checkout of each runtime that reads .agents/skills.
const SHARED = '.agents';

module.exports = (lib) => {
  const { Missing, NAME, isObject } = lib;
  const { agentOf, homeOf } = require('./roles.cjs')(lib);
  // The agent of software-factory that fills each role, when roles.json binds none.
  const AGENTS = new Map(ROLES);

  // found returns the first of files that is a regular file, or null.
  function found(files) {
    for (const file of files) {
      try {
        if (fs.statSync(file).isFile()) return file;
      } catch {
        // Not there.
      }
    }
    return null;
  }

  // folders returns the plugin folder, and when it is a module of home, <home>/modules/<module>,
  // each module beside it, as lib/models.cjs reads them.
  const folders = (plugin, home) => (home && path.dirname(plugin) === path.join(home, 'modules')
    ? lib.pluginFolders(plugin) : [plugin]);

  // agentFiles returns the paths where the file of agent can be, in order: from the .agents of
  // the checkout, each place of a runtime that reads .agents/skills in home; else each end of
  // AGENT_FILES in the agents/ of each folder of plugin.
  // shortcut: from .agents, in a home for two such runtimes, the lookup takes the file of the
  // first one, also for a session of the other; both change with the agent's source. Read the
  // runtime of the session when qory records it.
  function agentFiles(plugin, home, agent) {
    if (path.basename(plugin) === SHARED) {
      return home ? AGENT_FILES.filter((one) => one.shared)
        .map((one) => path.join(home, one.folder, `${agent}${one.end}`)) : [];
    }
    return folders(plugin, home).flatMap((folder) =>
      ENDS.map((end) => path.join(folder, 'agents', `${agent}${end}`)));
  }

  // declared returns { skill, roles } of kind in the STEP_ROLES_FILE of the modules of plugin,
  // or null when no module declares kind. A file that cannot be read or breaks the form is a
  // fault of its module, and the Missing names the cause.
  function declared(plugin, kind) {
    for (const { name, folder } of lib.moduleFolders(plugin)) {
      const file = path.join(folder, STEP_ROLES_FILE);
      const fault = (cause) => new Missing(`Fix ${STEP_ROLES_FILE} of a module, then compose ` +
        'the harness with qory again.', [`${cause}: ${file}.`]);
      const data = readDeclared(file, (cause) => fault(`The ${STEP_ROLES_FILE} of the module ` +
        `${name} ${cause}`));
      if (data === null || !Object.hasOwn(data, kind)) continue;
      const entry = data[kind];
      if (!isObject(entry) || typeof entry.skill !== 'string' || !NAME.test(entry.skill) ||
        !Array.isArray(entry.roles) ||
        !entry.roles.every((role) => typeof role === 'string' && NAME.test(role))) {
        throw fault(`The ${kind} entry of the module ${name} lacks a skill name or a list of ` +
          'role names');
      }
      return entry;
    }
    return null;
  }

  // readDeclared returns the object of file, a STEP_ROLES_FILE, or null when it does not
  // exist. It throws fault(cause) for a file that is no regular file, is larger than
  // MAX_BYTES, cannot be read, is not valid JSON or is no JSON object.
  function readDeclared(file, fault) {
    let stat;
    try {
      stat = fs.statSync(file);
    } catch (error) {
      if (error && error.code === 'ENOENT') return null;
      throw fault('cannot be read');
    }
    if (!stat.isFile()) throw fault('is not a regular file');
    if (stat.size > MAX_BYTES) throw fault(`is larger than ${MAX_BYTES / 1024} KiB`);
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      throw fault('cannot be read');
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw fault('is not valid JSON');
    }
    if (!isObject(data)) throw fault('is not a JSON object');
    return data;
  }

  // stepFiles returns the SKILL.md and the agent files of the step id of workflow, in that
  // order, each a file that exists. A file that its places lack is left out, and so is an
  // agent that roles.json binds to no role of the step.
  function stepFiles(io, { id, workflow }) {
    if (!io.plugin) return [];
    const kind = String(id).split(':')[0];
    const roles = Object.hasOwn(STEP_ROLES, kind) ? STEP_ROLES[kind] : undefined;
    const step = roles === undefined ? declared(io.plugin, kind)
      : roles && { skill: `workflow-${workflow}`, roles };
    if (!step) return [];
    const home = homeOf(io.plugin);
    const files = [found(folders(io.plugin, home).map((folder) =>
      path.join(folder, 'skills', step.skill, 'SKILL.md')))];
    for (const role of step.roles) {
      const agent = agentOf(home, role, AGENTS.get(role));
      if (typeof agent !== 'string' || !NAME.test(agent)) continue;
      files.push(found(agentFiles(io.plugin, home, agent)));
    }
    return files.filter(Boolean);
  }

  return { stepFiles, STEP_ROLES_FILE };
};
// scripts/checks.test.js compares AGENT_FILES with the agent files that qory composes.
module.exports.AGENT_FILES = AGENT_FILES;
