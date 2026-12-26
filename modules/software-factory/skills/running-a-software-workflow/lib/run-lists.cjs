// The lists of a run that qory writes as members of qory in the inputs.json of the harness
// home: qory.credential_variables and qory.key_shapes, and what qory writes there about the
// session: its models and the cap of a shell call. The home is the one that bindHome
// binds to the env object of a verb: workflow-checks.cjs binds the home that pluginHome of core
// finds from the plugin folder of the verb, or none, before the verb runs. qory names the
// same folder in $QORY_HARNESS_HOME, but the read never takes that variable, which an agent
// can set for a command. A read with an env object that no call bound is a fault of the
// harness and throws an Error. The read follows the rules of qoryInputs of
// hooks/end-gate.cjs of core: the home is an absolute path, lstat shows a regular file, and
// the file has at most MAX_INPUTS bytes. Unlike qoryInputs, it fails closed: a file that
// breaks a rule is a problem, and only a home or a file that is not there means the
// defaults. This file requires no file of lib/ but shown.cjs,
// because secrets.cjs requires it, and repository-settings.cjs requires secrets.cjs.
//
// The names of the variables of a run's credentials are the union of three lists: the floor,
// from denied-variables.json of this skill; the file credential-variables.json in the folder
// of each module, in which a module of a runtime or a vendor lists its names; and
// qory.credential_variables of inputs.json, which qory writes in every run with the names of
// the runtime and those that the deployment adds. Each file of a module is
// {"credential_variables": [...]}, and an entry of a list is the exact name of a variable, or
// a prefix that ends in *, such as QORY_*: the form of the entries of the floor, which runKey
// of secrets.cjs matches. The folders of the modules are the module of the skill, those of
// the source tree that the caller passes, and in a composed run each folder in <home>/modules,
// where qory links or copies each module of the harness, with home the harness home that
// pluginHome of core finds from the plugin folder or the skill. $QORY_HARNESS_HOME, which an
// agent can set for a command, gives no module.
//
// denied-variables.json is a copy, byte for byte, of Forager's
// contracts/forager/v1/denied-variables.json, the variables that Forager keeps from an agent.
// The floor is its forge_tokens, its model_keys and the entry QORY_* of its patterns. Its
// names and its other patterns, such as PATH, HOME and *_PROXY, are no credentials: the app
// needs them. The list keeps its variables only from the serve command of the preflight, of
// demo and of film, in serveEnv of lib/preflight-run.cjs; a test command of a check, which
// lib/supervise.cjs starts, runs with the session's environment without the variables that
// mark an agent, as the serve command does.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { shown } = require('./shown.cjs');

// The most bytes of inputs.json that member reads, as repository-settings.cjs reads it.
const MAX_INPUTS = 16 * 1024 * 1024;

// The fix of an inputs.json that breaks a rule of the read, or of a member whose value is no
// value of its kind; the line after it is the cause.
const FIX = 'Start the run again with qory, which writes inputs.json: the run\'s lists cannot ' +
  'be read.';
const WHERE = '$QORY_HARNESS_HOME/inputs.json';

// The harness home of each env object that bindHome bound: a path, or null for none.
const HOMES = new WeakMap();

// bindHome binds home, the harness home of a verb or null, to env, the env object of the verb.
// It throws an Error for an env that is no object, a fault of the harness.
function bindHome(env, home) {
  if (env === null || typeof env !== 'object') {
    throw new Error('Fix the call of bindHome: give the env object of the verb.');
  }
  HOMES.set(env, typeof home === 'string' ? home : null);
}

// boundHome returns the harness home that bindHome bound to env, or null. It throws an Error
// for an env that no call bound, a fault of the harness, as a missing argument would be.
function boundHome(env) {
  if (env === null || typeof env !== 'object' || !HOMES.has(env)) {
    throw new Error('Fix the call that reads the lists of the run: bind the env of the verb ' +
      'with bindHome first.');
  }
  return HOMES.get(env);
}

// The result of qoryOf of the newest read, by the path, inode, size and time of the file,
// since a scan reads it for each commit and each line of a finding.
let last = { stamp: null, got: null };

// stampOf returns the words of the state of the file with stat, which change when it changes.
const stampOf = (file, stat) => [file, stat.ino, stat.size, stat.mtimeMs].join('\0');

// shortcut: qoryOf repeats the rules of qoryInputs of hooks/end-gate.cjs of core, which this
// module does not require, so the two reads can drift apart; join them when the modules share
// a reader.
// isMap reports whether value is a JSON object, and kindOf returns the words for the type of a
// value, as those of lib/repository-settings.cjs, which this file cannot require, since that
// file requires secrets.cjs, which requires this one.
const isMap = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const kindOf = (value) => {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'a list';
  return typeof value === 'object' ? 'a map' : `a ${typeof value}`;
};

// qoryOf returns { qory } of inputs.json of the home that bindHome bound to env: the member
// qory, a map, or null for a file with no member qory, no home, a relative home and no file.
// For a link, a file of more than MAX_INPUTS bytes, a file that is no regular file, cannot be
// read, with the code of the error, or is no JSON or not a JSON object, and a member qory that
// is no map, it returns { problem }, FIX and the cause. The cause of a member qory that is no
// map has the words of readQory of lib/repository-settings.cjs; the others are this file's,
// and name the file $QORY_HARNESS_HOME/inputs.json, the words by which a session knows it.
function qoryOf(env) {
  const home = boundHome(env);
  if (typeof home !== 'string' || !path.isAbsolute(home)) return { qory: null };
  const file = path.join(home, 'inputs.json');
  const broken = (words) => ({ problem: [FIX, `${WHERE} ${words}.`] });
  let stat;
  try {
    stat = fs.lstatSync(file);
  } catch (error) {
    return error.code === 'ENOENT' || error.code === 'ENOTDIR' ? { qory: null }
      : broken(`cannot be read: ${error.code}`);
  }
  if (stat.isSymbolicLink()) return broken('is a link');
  if (stat.size > MAX_INPUTS) return broken(`has more than ${MAX_INPUTS / 1024 / 1024} MB`);
  if (!stat.isFile()) return broken('is no regular file');
  const stamp = stampOf(file, stat);
  if (last.stamp !== stamp) {
    let got;
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (error) {
      return broken(`cannot be read: ${error.code}`);
    }
    try {
      const data = JSON.parse(text);
      if (!isMap(data)) {
        got = broken('is not a JSON object');
      } else if (data.qory !== undefined && !isMap(data.qory)) {
        got = { problem: [FIX, `qory in inputs.json is ${kindOf(data.qory)}, not a map.`] };
      } else {
        got = { qory: data.qory === undefined ? null : data.qory };
      }
    } catch {
      got = broken('is no JSON');
    }
    last = { stamp, got };
  }
  return last.got;
}

// homeProblem returns the fix and the cause of an inputs.json of the home that bindHome bound
// to env that qoryOf cannot read, as lines, or null. It is the one reader of that file: the
// verbs print its lines for such a file, as runId of core reads it through the registry.
function homeProblem(env) {
  return qoryOf(env).problem || null;
}

// member returns { value, home } for the member name of qory in the inputs.json of env, with
// home the harness home that bindHome bound to env, { none: true } when the file or the
// member is not there, or { problem }, the fix and the cause of an inputs.json that qoryOf
// cannot read.
function member(env, name) {
  const got = qoryOf(env);
  if (got.problem) return { problem: got.problem };
  if (!got.qory || !Object.hasOwn(got.qory, name)) return { none: true };
  return { value: got.qory[name], home: boundHome(env) };
}

// A model id as the build ledger takes it: 1 to 100 printable ASCII characters.
const MODEL = /^[!-~]{1,100}$/;

// agentModel returns the model of a start of agent, its name without the prefix of the runtime,
// in the session of env: qory.agent_models[<agent>], which qory writes for an agent whose tier
// has a model, else qory.model, the model of the session. It returns unknown with neither, as
// outside a run, and for a value that is no MODEL.
function agentModel(env, agent) {
  const qory = qoryOf(env).qory || {};
  const models = isMap(qory.agent_models) ? qory.agent_models : {};
  const id = Object.hasOwn(models, agent) ? models[agent] : qory.model;
  return typeof id === 'string' && MODEL.test(id) ? id : 'unknown';
}

// shellCallMax returns the most time of a shell call of the agent in the session of env, in ms:
// qory.runtime_limits.shell_call_max_ms, or Infinity without one, as for a runtime with no such
// cap and outside a run.
function shellCallMax(env) {
  const { runtime_limits: limits } = qoryOf(env).qory || {};
  const most = isMap(limits) ? limits.shell_call_max_ms : undefined;
  return Number.isInteger(most) && most > 0 ? most : Infinity;
}

// The form of an entry of a list of variable names: a name, or a prefix with * at its end.
const ENTRY = /^[A-Za-z_][A-Za-z0-9_]*\*?$/;
const LIST = 'credential_variables';
const MODULE_FILE = 'credential-variables.json';
const FLOOR_FILE = path.join(__dirname, '..', 'denied-variables.json');
// The folder of the module that ships this skill, software-factory, whose MODULE_FILE
// credentialNames always reads. It is the module when require resolved a linked skill to it;
// where qory copies the skill into a plugin folder, in a home or, as for the Codex home of a
// walled run, outside it, it is that plugin folder, which has no file of the module, and the
// copy of the module in <home>/modules has the rows, with home the one that pluginHome finds
// from this plugin folder: above it, or in the file qory-harness-home beside its skills/,
// never from a variable that the agent can set.
const SKILL_MODULE = path.join(__dirname, '..', '..', '..');
// The stop of a copied skill for which pluginHome finds no harness home.
const NO_HOME = 'Run preflight in a session that qory launched: this checks.cjs is in no ' +
  'harness home.';
const MODULE = 'software-factory';
// The manifest of a module, by which the registry of core tells a module from a plugin folder.
const MANIFEST = 'qory-module.yaml';
// The entry of the patterns of FLOOR_FILE for the variables of qory.
const QORY = 'QORY_*';

// badEntry returns the first entry of list that is no name or prefix, as shown.cjs shows it,
// or null.
function badEntry(list) {
  const at = list.findIndex((entry) => typeof entry !== 'string' || !ENTRY.test(entry));
  return at < 0 ? null : shown(list[at]);
}

// The cause of the problem of a list with the bad entry bad.
const badLine = (bad) => `${bad} is no variable name or prefix.`;

// floorOf returns the floor of data, the JSON of FLOOR_FILE: the entries of forge_tokens and
// model_keys, then QORY. It throws an Error, a fault of the harness, when a member is no list
// of names and prefixes, or when patterns has no QORY, so that the floor never lacks it.
function floorOf(data) {
  const file = 'denied-variables.json of running-a-software-workflow';
  const fault = (words) => new Error(`Fix ${file}: ${words}.`);
  const lists = ['forge_tokens', 'model_keys', 'patterns'].map((name) => {
    const list = data !== null && typeof data === 'object' ? data[name] : undefined;
    if (!Array.isArray(list)) throw fault(`${name} is no list`);
    return list;
  });
  const [forge, model, patterns] = lists;
  const bad = badEntry([...forge, ...model]);
  if (bad) throw new Error(`Fix ${file}.\n${badLine(bad)}`);
  if (!patterns.includes(QORY)) throw fault(`its patterns have no ${QORY}`);
  return [...forge, ...model, QORY];
}

const FLOOR = floorOf(JSON.parse(fs.readFileSync(FLOOR_FILE, 'utf8')));

// inputsList returns { list } of the member field of qory in the inputs.json of env, { none }
// without it, or { problem }, the fix and the cause of an inputs.json that member cannot read
// or of a value that is no list of names and prefixes.
function inputsList(env, field) {
  const got = member(env, field);
  if (got.problem) return { problem: got.problem };
  if (got.none) return { none: true };
  const list = Array.isArray(got.value) ? got.value : [got.value];
  const bad = badEntry(list);
  return bad ? { problem: [`Fix qory.${field} in inputs.json.`, badLine(bad)] } : { list };
}

// homeModules returns the folders in <home>/modules, or none for a home that is null.
function homeModules(home) {
  if (typeof home !== 'string') return [];
  const root = path.join(home, 'modules');
  try {
    return fs.readdirSync(root).sort().map((name) => path.join(root, name));
  } catch {
    return [];
  }
}

// realOf returns the real path of folder, or its absolute path when it cannot be resolved.
function realOf(folder) {
  try {
    return fs.realpathSync(folder);
  } catch {
    return path.resolve(folder);
  }
}

// credentialNames returns { names }, the floor, the names of the file MODULE_FILE of the
// module of the skill, of each folder of folders and of each folder in <home>/modules of the
// homes below, each real folder read once, and those of qory.credential_variables in the
// inputs.json of env, each once, or { problem }, the fix and the cause of a list that is no
// list of names and prefixes, or NO_HOME. pluginHome is pluginHome of lib/plugin.cjs of core,
// which finds the harness home of a plugin folder and reads no variable, and plugin the plugin
// folder of the verb. The module of the skill is SKILL_MODULE when it has MANIFEST; else the
// skill is a copy in a plugin folder, and it is <home>/modules/software-factory of the home of
// SKILL_MODULE, which must be found. Its file must be there; a folder without the file adds
// nothing. The modules are those of the union of the home of SKILL_MODULE and the home of
// plugin. $QORY_HARNESS_HOME gives no module.
function credentialNames(env, folders = [], pluginHome = null, plugin = null) {
  const names = [...FLOOR];
  const read = new Set();
  const linked = fs.existsSync(path.join(SKILL_MODULE, MANIFEST));
  const above = linked || !pluginHome ? null : pluginHome(SKILL_MODULE);
  if (!linked && !above) return { problem: [NO_HOME] };
  const skillModule = linked ? SKILL_MODULE : path.join(above, 'modules', MODULE);
  const home = pluginHome && plugin ? pluginHome(plugin) : null;
  for (const folder of [skillModule, ...folders, ...homeModules(above), ...homeModules(home)]) {
    const real = realOf(folder);
    if (read.has(real)) continue;
    read.add(real);
    const where = path.join(folder === skillModule ? MODULE : path.basename(folder), MODULE_FILE);
    let list;
    try {
      list = JSON.parse(fs.readFileSync(path.join(folder, MODULE_FILE), 'utf8'))[LIST];
    } catch (error) {
      const gone = error && (error.code === 'ENOENT' || error.code === 'ENOTDIR');
      if (gone && folder !== skillModule) continue;
      list = null;
    }
    if (!Array.isArray(list)) {
      return { problem: [`Write ${where} as {"${LIST}": [<name or prefix>, ...]}.`] };
    }
    const bad = badEntry(list);
    if (bad) return { problem: [`Fix ${where}.`, badLine(bad)] };
    names.push(...list);
  }
  const got = inputsList(env, LIST);
  if (got.problem) return got;
  if (got.list) names.push(...got.list);
  return { names: [...new Set(names)] };
}

module.exports = {
  FIX, FLOOR, FLOOR_FILE, MAX_INPUTS, NO_HOME, agentModel, bindHome, boundHome,
  credentialNames, floorOf, homeProblem, member, shellCallMax,
};
