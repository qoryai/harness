// The harness home that qory composes for a session, for the tests that call the checks script.
// The checks find the home from the plugin folder that the script starts from, as pluginHome of
// modules/core/skills/running-a-workflow/lib/plugin.cjs walks up from it, never from
// QORY_HARNESS_HOME, and they take the run's ID from qory.run_id of inputs.json in that home,
// never from QORY_RUN_ID.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { moduleDirs } = require('./module-dirs.cjs');

const MODULES = path.join(__dirname, '../modules');
// The folder of each module of this checkout by its name, such as nextjs at
// modules/software-factory/plugins/nextjs.
const FOLDERS = new Map(moduleDirs(MODULES).map(({ name, folder }) => [name, folder]));

// folderOf returns the folder of the module name in this checkout.
function folderOf(name) {
  if (!FOLDERS.has(name)) throw new Error(`Name a module of ${MODULES}: ${name} is none.`);
  return FOLDERS.get(name);
}

// compose makes home a home that qory composes: a real folder modules with a link to each
// module of this checkout by its name, as qory links each module to its source. It returns the
// plugin folder <home>/modules/core. A link that exists stays.
function compose(home) {
  const modules = path.join(home, 'modules');
  fs.mkdirSync(modules, { recursive: true });
  for (const [name, folder] of FOLDERS) {
    const link = path.join(modules, name);
    if (!fs.existsSync(link)) fs.symlinkSync(folder, link);
  }
  return path.join(modules, 'core');
}

// linkPlugin links the skills and agents of core and software-factory into folder, as qory
// links them into the plugin of a runtime, such as <home>/claude/plugin or <home>/codex, and
// returns folder. As qory places them, a skill with a Markdown file that holds a reference,
// ${qory:...}, is a real folder with a link to each entry of its source, so pluginHome walks
// from the plugin folder, not from this checkout; any other skill is one link to its source.
function linkPlugin(folder) {
  for (const kind of ['skills', 'agents']) {
    fs.mkdirSync(path.join(folder, kind), { recursive: true });
    for (const module of ['core', 'software-factory']) {
      for (const entry of fs.readdirSync(path.join(MODULES, module, kind))) {
        const link = path.join(folder, kind, entry);
        const source = path.join(MODULES, module, kind, entry);
        if (fs.existsSync(link)) continue;
        if (kind === 'skills' && fs.statSync(source).isDirectory() && referenced(source)) {
          fs.mkdirSync(link);
          for (const one of fs.readdirSync(source)) {
            fs.symlinkSync(path.join(source, one), path.join(link, one));
          }
        } else {
          fs.symlinkSync(source, link);
        }
      }
    }
  }
  return folder;
}

// referenced tells whether a Markdown file below folder holds a reference, ${qory:...}.
function referenced(folder) {
  return fs.readdirSync(folder, { recursive: true }).some((name) => name.endsWith('.md') &&
    fs.statSync(path.join(folder, name)).isFile() &&
    /\$\{qory:[^}]*\}/.test(fs.readFileSync(path.join(folder, name), 'utf8')));
}

// pluginAt composes home and links plugin, a plugin folder of a runtime, at <home>/claude/plugin,
// as qory places the plugin of Claude Code, and returns that path. A link that exists stays.
function pluginAt(home, plugin) {
  compose(home);
  const placed = path.join(home, 'claude', 'plugin');
  fs.mkdirSync(path.dirname(placed), { recursive: true });
  if (!fs.existsSync(placed)) fs.symlinkSync(plugin, placed);
  return placed;
}

// pluginOf returns the plugin folder of a call whose env names a session's home in
// QORY_HARNESS_HOME, as qory sets it: <home>/modules/core of that home, composed. Without an
// absolute QORY_HARNESS_HOME it returns fallback, the plugin folder of this checkout.
function pluginOf(env, fallback) {
  const home = env && env.QORY_HARNESS_HOME;
  return typeof home === 'string' && path.isAbsolute(home) ? compose(home) : fallback;
}

// writeInputs writes data, the JSON object of an inputs file, to file, and outputs.json beside
// it, as qory writes both: data.qory.outputs, [] when it is not given, goes to outputs.json and
// not to file.
function writeInputs(file, data) {
  const { outputs = [], ...qory } = data.qory || {};
  fs.writeFileSync(file, JSON.stringify(data.qory ? { ...data, qory } : data));
  fs.writeFileSync(path.join(path.dirname(file), 'outputs.json'), JSON.stringify(outputs));
}

// launchSnapshot writes to folder the start artifacts that qory gives a session of Build from
// store, a store of artifacts with an index.json: the newest version of the build plan that counts
// and the approved version of each other type, with an index.json of those versions alone. So it
// has no acceptance lock that a gate did not approve. It returns folder.
function launchSnapshot(store, folder) {
  const index = JSON.parse(fs.readFileSync(path.join(store, 'index.json'), 'utf8'));
  const artifacts = index.artifacts.flatMap((one) => {
    const kept = one.type === 'build-plan'
      ? one.versions.filter((each) => !each.cancelled && !each.withdrawn)
        .sort((a, b) => a.number - b.number).at(-1)
      : one.versions.find((each) => each.id === one.approved_version && !each.withdrawn);
    if (!kept) return [];
    const at = path.join(one.type, one.name || 'main', `v${kept.number}`);
    fs.cpSync(path.join(store, at), path.join(folder, at), { recursive: true });
    return [{ ...one, versions: [kept], newest_version: kept.number,
      approved_version: one.approved_version === kept.id ? kept.id : null }];
  });
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'index.json'), JSON.stringify({ ...index, artifacts }));
  return folder;
}

// storeLock adds to store, a store of artifacts, version 1 of the acceptance lock in the form that
// a run of write-acceptance-checks pushes, with a check of each [path, bytes] of checks, locked at
// commit, and returns store.
function storeLock(store, checks, commit) {
  const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
  const folder = path.join(store, 'acceptance-lock', 'main', 'v1');
  fs.mkdirSync(folder, { recursive: true });
  const text = JSON.stringify({ criteria: { version: 1 }, start_commit: commit, commit,
    checks: checks.map(([file, bytes], at) => ({ criterion: `ac-${at + 1}`, path: file,
      sha256: hash(bytes), command: 'node test.js {files}', format: 'junit', failed_with: 1 })),
    step_manifest: { steps: checks.map(([file], at) => ({ id: `ac-${at + 1}`,
      command: `node test.js ${file}`, result_file: 'out/junit.xml', minutes: 10,
      read_only: [{ path: file }] })) } });
  fs.writeFileSync(path.join(folder, 'acceptance-lock.json'), text);
  const file = path.join(store, 'index.json');
  const index = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { artifacts: [] };
  index.artifacts.push({ type: 'acceptance-lock', name: 'main', approved_version: null,
    newest_version: 1, versions: [{ id: 'av_lock1', number: 1, at: '2026-11-30T10:00:00Z',
      writer: { kind: 'run', run_id: 'run_0', workflow: 'write-acceptance-checks' },
      files: [{ filename: 'acceptance-lock.json', sha256: hash(text) }] }] });
  fs.writeFileSync(file, JSON.stringify(index));
  return store;
}

// runHome composes folder as the home of a session in a run, with an inputs.json whose
// qory has run_id run_1 and the members of qory, and outputs.json beside it, as writeInputs
// writes them, and returns the plugin folder <folder>/modules/core.
function runHome(folder, qory = {}) {
  const plugin = compose(folder);
  writeInputs(path.join(folder, 'inputs.json'), { qory: { run_id: 'run_1',
    harness_extensions: {}, start_commits: [], start_artifacts: '', ...qory } });
  return plugin;
}

// decoy composes folder as a home with an inputs.json whose qory has run_id run_decoy and the
// members of decoyQory, for a QORY_HARNESS_HOME that names another home than the one that the
// script starts from, and returns the folder.
function decoy(folder, decoyQory = {}) {
  runHome(folder, { run_id: 'run_decoy', ...decoyQory });
  return folder;
}

module.exports = { compose, linkPlugin, pluginAt, pluginOf, runHome, decoy, folderOf, writeInputs,
  launchSnapshot, storeLock, MODULES };
