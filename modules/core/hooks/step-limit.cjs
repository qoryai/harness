// The step limit of an agent that writes files, which the adapters of tool-guard.cjs run in
// a run, when QORY_RUN_ID is set. After the limit of the agent, steps in a row that write no
// file, push no artifact and run no check, the guard denies each call of the agent except a
// write or a run of a check, until a step writes or runs a check, as runsCheck of
// tool-guard.cjs reads it. Until the agent's first write, the limit is LIMIT plus one step
// for each skill that the agent's file tells it to load, as limitOf reads it, so that the
// loads of those skills leave LIMIT steps to read; after it, the limit is LIMIT. A step is
// one model step:
// one answer of the model with its calls, however many run at once.
// A step writes when one of its calls writes a file below the working folder outside .qory/,
// or in the artifact folder (.qory/artifacts or /tmp/qory-artifacts), or pushes an
// artifact, as countsAsWrite of tool-guard.cjs reads it. A write of report files alone,
// <agent>-<n>.md in .reports of the artifact folder, counts as no write, and passes the limit:
// it neither resets the count nor ends the skill steps of the first write.
// The main session, whose input has no agent_id, and a read-only agent on Claude Code are
// exempt: their stop is the time limit and the end check. A read-only agent is one whose file
// $QORY_HARNESS_HOME/modules/<module>/agents/<name>.md has a `tools` key that lists tools,
// none of them in WRITING, or Write alone when tool-guard.cjs lets the agent write only its
// reports, as reportOnly reads it; readOnly reads the name from agent_type. On Codex, every
// agent counts, because apply_patch writes in every role.
//
// The count of an agent is in <root>/.qory/build/steps/<session_id>--<agent_id>.json, where
// root is the working folder of the run. When root cannot be written at the first count of
// the session, as in a run that only reads it, the counts of the session are in the folder of
// spareOf, outside root, and stay there; see folderOf. The guard denies an agent's write to
// .qory/build/ and, when it holds the counts, to that folder, so only this file's code
// changes the count. The count file also records whether the agent wrote. A
// count file that exists but cannot be read,
// or that writable reports cannot be written, counts as LIMIT and as written, and so does a
// missing count file of an agent with the marker file <session_id>--<agent_id>.seen, which save
// writes beside the count. A new agent, with
// neither file, starts at 0. Only the event at the end of a step changes the count, and
// PreToolUse only reads it:
// - Claude Code fires PostToolBatch once per step, in an agent too, with agent_id,
//   agent_type and tool_calls, every call of the step, a call that the guard denied
//   included. A step that only returns the report fires it; a last step with text alone
//   fires none. PreToolUse appends the tool_use_id of each call it denies to
//   <session_id>--<agent_id>.denied, and PostToolBatch counts no write of those calls, so
//   a write that the guard denied does not reset the count.
// - Codex fires PreModelRequest before each model request, with agent_id and agent_type in an
//   agent. PreToolUse appends one line per call to <session_id>--<agent_id>.calls, so calls
//   at once do not race; PreModelRequest reads the lines of the step before it, sets the
//   count and removes the file. A step with no line, such as the first request of a turn,
//   counts as a step that wrote nothing; the first request of a new agent sets its count
//   to 0.
// An error while the end of a step reads its calls still counts the step, as one that
// wrote nothing. PostToolBatch saves that count before it reads the calls, so a hook process
// that ends while it reads them, as when it runs out of memory, leaves the step counted too.
// end-gate-claude.cjs and end-gate-codex.cjs remove the files of the session when it ends.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// The steps in a row that write nothing, after which the guard denies all but a write, before
// the steps of the skills that limitOf adds.
const LIMIT = 12;
// reasonOf returns the deny of an agent that reached limit, its limit.
const reasonOf = (limit) => `Write your output now: ${limit} steps in a row wrote nothing.\n` +
  'A write, `qory artifact push` or a run of a check resets the count; until then every ' +
  'other call is denied.';
const REASON = reasonOf(LIMIT);
// A reference to a skill in the file of an agent, `${qory:skills/<name>}`, as the module
// source has it: qory links or copies each module of the home from its source.
const SKILL_REFERENCE = /\$\{qory:skills\/([a-z0-9][a-z0-9-]*)\}/g;
// The first line of the deny when the count cannot be written, so that it cannot go up.
const UNWRITABLE = 'Report to a member: the step limit cannot write the step count of this ' +
  'agent.\nThe count folder is ';
// The tools whose presence in an agent's `tools` key make it an agent that may write.
const WRITING = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash', 'apply_patch']);
// The agents that review the file of a step inside a session: tool-guard.cjs lets each of them
// write its reports only, so Write in their `tools` key leaves them read-only agents.
const STEP_REVIEWERS = new Set(['check-reviewer', 'plan-reviewer']);
// The prefix of an agent of the harness's Claude Code plugin in agent_type.
const PLUGIN = 'harness:';
// The folder of the counts, below the working folder, in the folder that the guard keeps
// agents from writing.
const STEPS = path.join('.qory', 'build', 'steps');

// safe returns text as a part of a file name.
const safe = (text) => String(text).replace(/[^A-Za-z0-9_.-]/g, '_');

// spareOf returns the folder of the counts for the working folder root when root cannot be
// written: qory-steps-<the first 16 characters of the SHA-256 of root>, right under the real
// temporary folder of os.tmpdir(), so that no folder above it belongs to an agent, which could
// remove it. In a run that only reads root, qory mounts root read-only and keeps the run's
// other folders under /tmp, which the user of the run can write.
function spareOf(root) {
  const hash = crypto.createHash('sha256').update(String(root)).digest('hex').slice(0, 16);
  let tmp = os.tmpdir();
  try {
    tmp = fs.realpathSync.native(tmp);
  } catch {
    // A temporary folder that does not exist: writable then reports that it cannot be written.
  }
  return path.join(tmp, `qory-steps-${hash}`);
}

// folderOf returns the folder of the counts of session in the working folder root: the
// folder that has a file of the session, <root>/.qory/build/steps first; else
// <root>/.qory/build/steps when root can be written, or spareOf(root). So the counts of a
// session stay in one folder: an agent that takes the write access to root away, or gives it
// back, starts no count again. The folder below root comes first because no agent can write
// it; an agent can write the folder outside while it holds no count of the session.
function folderOf(root, session) {
  const inside = path.join(root, STEPS);
  const spare = spareOf(root);
  const prefix = `${safe(session || 'session')}--`;
  // A folder below root that exists but cannot be read, as after `chmod 000 "$PWD"`, may
  // hold a count, so it stays the folder of the counts, which then cannot be written.
  const holds = (dir, unread) => {
    try {
      return fs.readdirSync(dir).some((entry) => entry.startsWith(prefix));
    } catch (error) {
      return unread && !(error && error.code === 'ENOENT');
    }
  };
  if (holds(inside, true)) return inside;
  if (holds(spare, false)) return spare;
  try {
    fs.accessSync(root, fs.constants.W_OK);
    return inside;
  } catch {
    return spare;
  }
}

// filesOf returns { count, calls }, the files of the agent of input below root, or null for
// the main session.
function filesOf(root, input) {
  if (typeof input.agent_id !== 'string' || input.agent_id === '') return null;
  const base = path.join(folderOf(root, input.session_id),
    `${safe(input.session_id || 'session')}--${safe(input.agent_id)}`);
  return { count: `${base}.json`, calls: `${base}.calls`, denied: `${base}.denied`,
    seen: `${base}.seen` };
}

// readOnly reports whether the agent of agent_type has a `tools` key that lists tools, none
// of them in WRITING but the Write of an agent that reportOnly passes, in its file under
// <home>/modules/*/agents/, where home is the composed harness. Only on Claude Code, where
// agent_type is PLUGIN and the name: a bare name can also be an agent of the project, so it
// may write. On Codex, every role can run apply_patch, whatever its file lists, so no agent
// is read-only. The key lists its tools on its line, split by commas, or as a YAML list on
// the lines after it. An agent with no file, no `tools` key or an empty list may write.
// When the home or the agent's file lies below root, the working folder, the file must lie
// in the real folder of the home, below root, where tool-guard.cjs denies each write; else
// an agent could edit its `tools` key.
function readOnly(home, agentType, runtime, root) {
  if (typeof agentType !== 'string' || agentType === '') return false;
  if (runtime !== 'claude' || !agentType.startsWith(PLUGIN)) return false;
  const name = agentType.slice(PLUGIN.length);
  const front = agentFront(home, name, root);
  const tools = front && listOf(front, 'tools');
  return Boolean(tools && tools.length) && !tools.some((one) => WRITING.has(one) &&
    !(one === 'Write' && reportOnly(home, name, root)));
}

// reportOnly reports whether tool-guard.cjs lets the agent name write only its reports, the
// scope of the guard and not the tools that it lists: an agent of STEP_REVIEWERS, or an agent
// whose `writes` key lists no file, as writesOf reads it. Each agent may also write its report
// file in .reports of the artifact folder, as ownReport of tool-guard.cjs reads it.
function reportOnly(home, name, root) {
  if (STEP_REVIEWERS.has(name)) return true;
  const files = writesOf(home, name, root);
  return Array.isArray(files) && files.length === 0;
}

// agentFront returns the front matter of the file of the agent name, as agentText finds the
// file, or null with no file or no front matter.
function agentFront(home, name, root) {
  const text = agentText(home, name, root);
  const front = text === null ? null : /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  return front ? front[1] : null;
}

// agentText returns the text of the file of the agent name under <home>/modules/*/agents/, in
// the first module in name order that has the file, or null: for no home, a name that is no
// agent name, no file, or a file that an agent could change, as guarded reads it.
function agentText(home, name, root) {
  if (typeof home !== 'string' || home === '') return null;
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) return null;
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
    return guarded(home, file, root) ? text : null;
  }
  return null;
}

// limitOf returns the limit of the agent of agentType before its first write: LIMIT, plus the
// number of skills that its file refers to, each name once, as agentText finds the file. On
// Claude Code, only an agent of the harness's plugin has a file of the harness, as readOnly
// reads it; on another runtime, the name with no prefix. With no such file, the limit is LIMIT.
function limitOf(home, agentType, runtime, root) {
  if (typeof agentType !== 'string' || agentType === '') return LIMIT;
  let name = agentType;
  if (name.startsWith(PLUGIN)) name = name.slice(PLUGIN.length);
  else if (runtime === 'claude') return LIMIT;
  const text = agentText(home, name, root);
  if (text === null) return LIMIT;
  return LIMIT + new Set([...text.matchAll(SKILL_REFERENCE)].map((one) => one[1])).size;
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
// folder, and runtime is claude or codex.
function counted({ input, env, root, runtime }) {
  if (!env.QORY_RUN_ID) return null;
  const files = filesOf(root, input);
  if (!files || readOnly(env.QORY_HARNESS_HOME, input.agent_type, runtime, root)) return null;
  return files;
}

// count returns { steps, wrote } from the count file of files: the steps in a row that wrote
// nothing, and whether a step of the agent wrote. A new agent, with no count file and no marker
// file, has { steps: 0, wrote: false }. A count file that is missing for an agent with a
// marker, cannot be read or has no count gives { steps: LIMIT, wrote: true }, the limit with
// no skill steps, so that a lost or broken file limits the agent.
function count(files) {
  const broken = { steps: LIMIT, wrote: true };
  let text;
  try {
    text = fs.readFileSync(files.count, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT' && !fs.existsSync(files.seen)) {
      return { steps: 0, wrote: false };
    }
    return broken;
  }
  try {
    const data = JSON.parse(text);
    const value = data.steps;
    return Number.isInteger(value) && value >= 0 ? { steps: value, wrote: data.wrote === true }
      : broken;
  } catch {
    return broken;
  }
}

// save writes steps to the count file of files, with wrote: true once the agent wrote,
// through a file beside it that it then renames, so that a read of the count returns the old
// or the new content, never a part of one. It also writes the marker file of the agent.
function save(files, steps, wrote) {
  fs.mkdirSync(path.dirname(files.count), { recursive: true });
  if (!fs.existsSync(files.seen)) fs.writeFileSync(files.seen, '');
  const part = `${files.count}.${process.pid}`;
  fs.writeFileSync(part, `${JSON.stringify(wrote ? { steps, wrote } : { steps })}\n`);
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

// limitOfArgs returns the limit of the agent of the hook input of args: LIMIT once the agent
// wrote, as wrote reports, else the limit that limitOf reads.
const limitOfArgs = ({ input, env, root, runtime }, wrote) => (wrote ? LIMIT
  : limitOf(env.QORY_HARNESS_HOME, input.agent_type, runtime, root));

// limited returns, for a call that writes nothing, UNWRITABLE when the count of the agent of
// input cannot be written, so that it cannot go up, and the deny of reasonOf when the agent
// reached its limit; else null. write reports whether the call writes.
function limited(args, write) {
  const files = counted(args);
  if (!files || write) return null;
  if (!writable(files)) {
    return `${UNWRITABLE}${path.dirname(files.count)}; until it can be written, each call ` +
      'that writes nothing is denied.';
  }
  const { steps, wrote } = count(files);
  const limit = limitOfArgs(args, wrote);
  return steps >= limit ? reasonOf(limit) : null;
}

// endStep sets the count of the agent of input at the end of a step: 0 when wrote, else one
// more, and records that the agent wrote once a step wrote. It returns the new count, or null
// when the agent is exempt. When the save fails, it removes the count file, so that the marker
// limits the agent, and throws the error.
function endStep(args, wrote) {
  const files = counted(args);
  if (!files) return null;
  const before = count(files);
  const steps = wrote ? 0 : before.steps + 1;
  try {
    save(files, steps, wrote || before.wrote);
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

// stepWithoutCalls sets the count at a Codex step with no line of a call: 0 for a new agent,
// with no count file and no marker file, else one more, as a step that wrote nothing.
function stepWithoutCalls(args) {
  const files = counted(args);
  if (!files) return null;
  if (!fs.existsSync(files.count) && !fs.existsSync(files.seen)) {
    save(files, 0, false);
    return 0;
  }
  return endStep(args, false);
}

// appendCall adds the line of one call of a Codex step: write reports whether it writes.
function appendCall(args, write) {
  const files = counted(args);
  if (!files) return;
  fs.mkdirSync(path.dirname(files.calls), { recursive: true });
  fs.appendFileSync(files.calls, `${JSON.stringify({ write })}\n`);
}

// appendDenied adds id, the tool_use_id of a Claude Code call that the guard denied.
function appendDenied(args, id) {
  const files = counted(args);
  if (!files || typeof id !== 'string' || id === '') return;
  fs.mkdirSync(path.dirname(files.denied), { recursive: true });
  fs.appendFileSync(files.denied, `${JSON.stringify(id)}\n`);
}

// takeDenied returns the set of tool_use_ids that the guard denied in the Claude Code step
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

// takeCalls returns the lines of the calls of the Codex step that ended, and removes them, or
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

// rootOf returns the working folder of the run, read through its links and in the case of
// its name on the disk, or null when none is known. It never reads the cwd of the hook's
// input, which on Codex is the folder that the model gives a shell call
// (core/src/tools/handlers/unified_exec/exec_command.rs:349-364 of Codex 0.167.2):
// - on Claude Code, CLAUDE_PROJECT_DIR, which Claude Code sets for each hook;
// - on Codex, start, the folder that the hook process runs in. Codex runs every hook in the
//   folder of the session (core/src/hook_runtime.rs:264-269,
//   hooks/src/engine/command_runner.rs:281).
function rootOf(runtime, env, start = process.cwd()) {
  let dir = null;
  if (runtime === 'claude') dir = env.CLAUDE_PROJECT_DIR;
  else if (runtime === 'codex') dir = start;
  if (typeof dir !== 'string' || dir === '') return null;
  try {
    return fs.realpathSync.native(dir);
  } catch {
    return null;
  }
}

// clear removes the counts of session_id in the working folder root, and invalidates the
// cache of the lock in root, when its folder exists, as lib/lock-cache.cjs of the harness home
// of script, the hook's path, does, so that the next session pulls the lock. It keeps the hold
// file, which an agent that still runs, as on Codex, may hold.
function clear(root, session, script = process.argv[1]) {
  try {
    const cache = require(path.join(path.resolve(path.dirname(script), '..'), 'modules', 'core',
      'skills', 'running-a-workflow', 'lib', 'lock-cache.cjs'));
    if (fs.existsSync(cache.filesOf(root).dir)) cache.invalidate(root);
  } catch {
    // A home with no cache code, or a folder that cannot be written, keeps no cache.
  }
  const dir = folderOf(root, session);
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

module.exports = { LIMIT, REASON, UNWRITABLE, STEP_REVIEWERS, readOnly, reportOnly, limitOf,
  reasonOf, writesOf, limited, endStep, stepWithoutCalls, appendCall, takeCalls, appendDenied,
  takeDenied, clear, folderOf, spareOf, rootOf, homeBelow };
