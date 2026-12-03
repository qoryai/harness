// The step limit of an agent that writes files, which the entry files of tool-guard.cjs run in
// a run, when QORY_RUN_ID is set. After LIMIT steps in a row that write no file and push no
// artifact, the guard denies each call of the agent except a write, until a step writes. A
// step is one model step: one answer of the model with its calls, however many run at once.
// A step writes when one of its calls writes a file below the working folder outside .qory/,
// or in the artifact folder (.qory/artifacts or /tmp/qory-artifacts), or pushes an
// artifact, as countsAsWrite of tool-guard.cjs reads it. Each function takes the runtime
// adapter, runtime-<name>.cjs, whose members tool-guard.cjs lists. The main session, for
// which agent of the adapter returns null, and a read-only agent are exempt: their stop is
// the time limit and the end check. A read-only agent is one whose file
// $QORY_HARNESS_HOME/modules/<module>/agents/<name>.md has a `tools` key that lists tools,
// none of them in writingTools of the adapter, or reportTool alone for an agent of
// STEP_REVIEWERS, which writes one report; readOnly reads the name with agentName of the
// adapter. An adapter with no writingTools has no read-only agent.
//
// The count of an agent is in <root>/.qory/build/steps/<session_id>--<agent_id>.json, where
// root is the working folder of the run, session_id is what session of the adapter returns
// and agent_id the id that agent of the adapter returns. The guard denies an agent's write to
// .qory/build/, so only this file's code changes the count. A count file that exists but
// cannot be read, or that writable reports cannot be written, counts as LIMIT, and so does a
// missing count file of an agent with the marker file <session_id>--<agent_id>.seen, which
// save writes beside the count. A new agent, with neither file, starts at 0. Only the event
// at the end of a step changes the count, and a call only reads it. stepModel of the runtime
// adapter sets how a step ends, and the event of the step, stepEnd or stepStart, reads it:
// - batch: the runtime fires one event at the end of each step, with every call of the step,
//   a call that the guard denied included. The guard appends the id of each call it denies
//   to <session_id>--<agent_id>.denied, and the end of the step counts no write of those
//   calls, so a write that the guard denied does not reset the count.
// - request: the runtime fires one event before each model request. Each call appends one
//   line to <session_id>--<agent_id>.calls, so calls at once do not race; the request reads
//   the lines of the step before it, sets the count and removes the file. A step with no
//   line, such as the first request of a turn, counts as a step that wrote nothing; the
//   first request of a new agent sets its count to 0.
// An error while the end of a step reads its calls still counts the step, as one that
// wrote nothing. A batch end saves that count before it reads the calls, so a hook process
// that ends while it reads them, as when it runs out of memory, leaves the step counted too.
// end-gate-claude.cjs and end-gate-codex.cjs remove the files of the session when it ends.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// The steps in a row that write nothing, after which the guard denies all but a write.
const LIMIT = 12;
const REASON = `Write your output now: ${LIMIT} steps in a row wrote nothing.\n` +
  'A write or `qory artifact push` resets the count; until then every other call is denied.';
// The first line of the deny when the count cannot be written, so that it cannot go up.
const UNWRITABLE = 'Report to a member: the step limit cannot write the step count of this ' +
  'agent.\nThe count folder is ';
// The agents that review the file of a step inside a session: tool-guard.cjs lets each of them
// write one file, its report, so reportTool in their `tools` key leaves them read-only agents.
const STEP_REVIEWERS = new Set(['check-reviewer', 'plan-reviewer']);
// The form of the name of an agent of the harness, which becomes a part of the path of its file:
// of an agent's file here, of a report file of a review session in tool-guard.cjs and of a
// role file in the runtime adapter of Codex.
const AGENT_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
// The folder of the counts, below the working folder, in the folder that the guard keeps
// agents from writing.
const STEPS = path.join('.qory', 'build', 'steps');

// safe returns text as a part of a file name.
const safe = (text) => String(text).replace(/[^A-Za-z0-9_.-]/g, '_');

// statOf returns the stat of file, or undefined when it is missing or cannot be read: the stat
// that agentName of a runtime adapter takes.
// shortcut: readOnly passes statOf, but no runtime adapter reaches it there: Claude Code reads
// no stat and Codex has no writingTools. It stays so that a runtime adapter with writingTools
// and an agentName that reads a stat needs no change of this file.
function statOf(file) {
  try {
    return fs.statSync(file, { throwIfNoEntry: false });
  } catch {
    return undefined;
  }
}

// folderOf returns the folder of the counts of a session in the working folder root.
const folderOf = (root) => path.join(root, STEPS);

// filesOf returns { count, calls }, the files of the agent of input below root, as agent of
// adapter reads it, or null for the main session.
function filesOf(root, input, adapter) {
  const agent = adapter.agent(input);
  if (agent === null) return null;
  const base = path.join(folderOf(root), `${safe(adapter.session(input) || 'session')}--` +
    `${safe(agent.id)}`);
  return { count: `${base}.json`, calls: `${base}.calls`, denied: `${base}.denied`,
    seen: `${base}.seen` };
}

// readOnly reports whether the agent of agentType has a `tools` key that lists tools, none
// of them in writingTools of adapter but the reportTool of an agent of STEP_REVIEWERS, in its
// file under <home>/modules/*/agents/, where home is the composed harness. The name of the
// file is agentName of adapter; a type with no name may write, and so does each agent of an
// adapter with no writingTools. The key lists its tools on its line, split by commas, or as
// a YAML list on the lines after it. An agent with no file, no `tools` key or an empty list
// may write.
// When the home or the agent's file lies below root, the working folder, the file must lie
// in the real folder of the home, below root, where tool-guard.cjs denies each write; else
// an agent could edit its `tools` key.
function readOnly(home, agentType, adapter, root) {
  if (typeof agentType !== 'string' || agentType === '') return false;
  const writing = adapter.writingTools;
  if (!writing) return false;
  const name = adapter.agentName(agentType, home, statOf);
  if (name === null) return false;
  const front = agentFront(home, name, root);
  const tools = front && listOf(front, 'tools');
  return Boolean(tools && tools.length) && !tools.some((one) => writing.includes(one) &&
    !(one === adapter.reportTool && STEP_REVIEWERS.has(name)));
}

// agentFront returns the front matter of the file of the agent name under
// <home>/modules/*/agents/, in the first module in name order that has the file, or null: for
// no home, a name that is no agent name, no file, no front matter, or a file that an agent
// could change, as guarded reads it.
function agentFront(home, name, root) {
  if (typeof home !== 'string' || home === '') return null;
  if (typeof name !== 'string' || !AGENT_NAME.test(name)) return null;
  let modules;
  try {
    modules = fs.readdirSync(path.join(home, 'modules')).sort();
  } catch {
    return null;
  }
  for (const module of modules) {
    const file = path.join(home, 'modules', module, 'agents', `${name}.md`);
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    if (!guarded(home, file, root)) return null;
    const front = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    return front ? front[1] : null;
  }
  return null;
}

// writesOf returns the files that the `writes` key of the file of the agent name lists, as
// agentFront finds the file, each a path below the artifact folder, or null with no file or
// no key. A key with no file, or a file with a part that is empty, . or .., or a path that
// starts with /, lists that the agent writes no file at all: an empty list.
function writesOf(home, name, root) {
  const front = agentFront(home, name, root);
  const files = front && listOf(front, 'writes');
  if (!files) return null;
  const plain = (file) => !path.isAbsolute(file) &&
    file.split(/[\\/]/).every((part) => part !== '' && part !== '.' && part !== '..');
  return files.every(plain) ? files : [];
}

// guarded reports whether the guard keeps file, the file of an agent under home, from a
// change through the home: file lies in homeBelow(home, root), or its real path lies outside
// root, the working folder, with home also outside root or below it. qory links each module
// of a home to its source, so in a home below root the file of an agent is the file of the
// source, outside root, and tool-guard.cjs denies a write through the link. A file whose real
// path lies in root outside the home, as a module source that is the checkout, is no file
// that the guard keeps: no limit reads it, since a session can write what its user can, and
// a limit read from it would add no boundary.
function guarded(home, file, root) {
  const inside = (full) => typeof root === 'string' && root !== '' &&
    (full === root || full.startsWith(`${root}${path.sep}`));
  let real;
  try {
    real = fs.realpathSync.native(file);
  } catch {
    return false;
  }
  const denied = homeBelow(home, root);
  if (denied) return real.startsWith(`${denied}${path.sep}`) || !inside(real);
  return !inside(real) && !inside(path.resolve(home));
}

// homeBelow returns the real folder of home when it lies below root, the working folder,
// where tool-guard.cjs denies each write, else null.
function homeBelow(home, root) {
  if (typeof home !== 'string' || home === '' || typeof root !== 'string' || root === '') {
    return null;
  }
  let real;
  try {
    real = fs.realpathSync.native(home);
  } catch {
    return null;
  }
  return real === root || real.startsWith(`${root}${path.sep}`) ? real : null;
}

// listOf returns the items that the key of front matter lists, or null with no key, as in
// `tools: Read, Grep`, `tools: [Read, Grep]`, or `tools:` with `- Read` on each line after.
function listOf(front, key) {
  const lines = front.split(/\r?\n/);
  const at = lines.findIndex((line) => line.startsWith(`${key}:`));
  if (at < 0) return null;
  const strip = (one) => one.trim().replace(/^['"]|['"]$/g, '');
  const inline = lines[at].slice(key.length + 1).replace(/#.*$/, '').trim();
  if (inline !== '') {
    return inline.replace(/^\[|\]$/g, '').split(',').map(strip).filter(Boolean);
  }
  const tools = [];
  for (const line of lines.slice(at + 1)) {
    const item = /^[ \t]*-[ \t]+(.*)$/.exec(line);
    if (!item) break;
    tools.push(strip(item[1].replace(/#.*$/, '')));
  }
  return tools.filter(Boolean);
}

// counted returns the files of the agent of input when its steps count: in a run, in an
// agent that may write. The composed harness is at QORY_HARNESS_HOME, root is the working
// folder, and adapter is the runtime adapter.
function counted({ input, env, root, adapter }) {
  if (!env.QORY_RUN_ID) return null;
  const files = filesOf(root, input, adapter);
  if (!files || readOnly(env.QORY_HARNESS_HOME, adapter.agent(input).type, adapter, root)) {
    return null;
  }
  return files;
}

// count returns the steps in a row that wrote nothing, from the count file of files: 0 when
// the agent is new, with no count file and no marker file, and LIMIT when the count file is
// missing for an agent with a marker, cannot be read or has no count, so that a lost or
// broken file limits the agent.
function count(files) {
  let text;
  try {
    text = fs.readFileSync(files.count, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT' && !fs.existsSync(files.seen)) return 0;
    return LIMIT;
  }
  try {
    const value = JSON.parse(text).steps;
    return Number.isInteger(value) && value >= 0 ? value : LIMIT;
  } catch {
    return LIMIT;
  }
}

// save writes steps to the count file of files, through a file beside it that it then
// renames, so that a read of the count returns the old or the new content, never a part of
// one. It also writes the marker file of the agent.
function save(files, steps) {
  fs.mkdirSync(path.dirname(files.count), { recursive: true });
  if (!fs.existsSync(files.seen)) fs.writeFileSync(files.seen, '');
  const part = `${files.count}.${process.pid}`;
  fs.writeFileSync(part, `${JSON.stringify({ steps })}\n`);
  fs.renameSync(part, files.count);
}

// writable reports whether save can write the count of files: the folder of the counts, or
// the nearest folder above it that exists, takes new files, and the count and marker files
// that exist can be written.
function writable(files) {
  let dir = path.dirname(files.count);
  while (!fs.existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  try {
    fs.accessSync(dir, fs.constants.W_OK | fs.constants.X_OK);
    for (const file of [files.count, files.seen]) {
      if (fs.existsSync(file)) fs.accessSync(file, fs.constants.W_OK);
    }
    return true;
  } catch {
    return false;
  }
}

// limited returns, for a call that writes nothing, UNWRITABLE when the count of the agent of
// input cannot be written, so that it cannot go up, and REASON when the agent reached LIMIT;
// else null. write reports whether the call writes.
function limited(args, write) {
  const files = counted(args);
  if (!files || write) return null;
  if (!writable(files)) {
    return `${UNWRITABLE}${path.dirname(files.count)}; until it can be written, each call ` +
      'that writes nothing is denied.';
  }
  return count(files) >= LIMIT ? REASON : null;
}

// endStep sets the count of the agent of input at the end of a step: 0 when wrote, else one
// more. It returns the new count, or null when the agent is exempt. When the save fails, it
// removes the count file, so that the marker limits the agent, and throws the error.
function endStep(args, wrote) {
  const files = counted(args);
  if (!files) return null;
  const steps = wrote ? 0 : count(files) + 1;
  try {
    save(files, steps);
  } catch (error) {
    try {
      fs.rmSync(files.count, { force: true });
    } catch {
      // The folder cannot be written either, and limited reads that.
    }
    throw error;
  }
  return steps;
}

// stepWithoutCalls sets the count at a request step with no line of a call: 0 for a new agent,
// with no count file and no marker file, else one more, as a step that wrote nothing.
function stepWithoutCalls(args) {
  const files = counted(args);
  if (!files) return null;
  if (!fs.existsSync(files.count) && !fs.existsSync(files.seen)) {
    save(files, 0);
    return 0;
  }
  return endStep(args, false);
}

// appendCall adds the line of one call of a request step: write reports whether it writes.
function appendCall(args, write) {
  const files = counted(args);
  if (!files) return;
  fs.mkdirSync(path.dirname(files.calls), { recursive: true });
  fs.appendFileSync(files.calls, `${JSON.stringify({ write })}\n`);
}

// appendDenied adds id, the id of a call of a batch step that the guard denied.
function appendDenied(args, id) {
  const files = counted(args);
  if (!files || typeof id !== 'string' || id === '') return;
  fs.mkdirSync(path.dirname(files.denied), { recursive: true });
  fs.appendFileSync(files.denied, `${JSON.stringify(id)}\n`);
}

// takeDenied returns the set of the ids of the calls that the guard denied in the batch step
// that ended, and removes them.
function takeDenied(args) {
  const files = counted(args);
  if (!files) return new Set();
  let text;
  try {
    text = fs.readFileSync(files.denied, 'utf8');
  } catch {
    return new Set();
  }
  fs.rmSync(files.denied, { force: true });
  return new Set(text.split('\n').filter(Boolean).map((line) => {
    try {
      return JSON.parse(line);
    } catch {
      return null;
    }
  }));
}

// takeCalls returns the lines of the calls of the request step that ended, and removes them, or
// null when the step had no call or the agent is exempt.
function takeCalls(args) {
  const files = counted(args);
  if (!files) return null;
  let text;
  try {
    text = fs.readFileSync(files.calls, 'utf8');
  } catch {
    return null;
  }
  fs.rmSync(files.calls, { force: true });
  return text.split('\n').filter(Boolean).map((line) => {
    try {
      return JSON.parse(line);
    } catch {
      return { write: false };
    }
  });
}

// rootOf returns the working folder of the run, as root of adapter returns it from env and
// start, the folder that the hook process runs in, read through its links and in the case of
// its name on the disk, or null when none is known.
function rootOf(adapter, env, start = process.cwd()) {
  const dir = adapter.root(env, start);
  if (typeof dir !== 'string' || dir === '') return null;
  try {
    return fs.realpathSync.native(dir);
  } catch {
    return null;
  }
}

// clear removes the counts of session_id in the working folder root.
function clear(root, session) {
  const dir = folderOf(root);
  const prefix = `${safe(session || 'session')}--`;
  let entries;
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.startsWith(prefix)) fs.rmSync(path.join(dir, entry), { force: true });
  }
}

module.exports = { LIMIT, REASON, UNWRITABLE, STEP_REVIEWERS, AGENT_NAME, readOnly, writesOf,
  limited, endStep, stepWithoutCalls, appendCall, takeCalls, appendDenied, takeDenied, clear,
  folderOf, rootOf, homeBelow };
