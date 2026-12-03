// The runtime adapter of Codex. tool-guard-codex.cjs passes it to run of tool-guard.cjs, and
// end-gate-codex.cjs to rootOf of step-limit.cjs; tool-guard.cjs lists the members that a
// runtime adapter exports. The shared code reads these facts of Codex from this file:
// - Codex runs the PreToolUse hook before every tool, with agent_id and agent_type in the input
//   of an agent's call. It names its tools apply_patch and Bash in the input, and runs
//   `apply_patch <<'EOF' ...` through its shell tool too, which the shared code reads as a
//   patch. It starts every agent with spawn_agent, which returns at once and has no key for
//   the background, so the guard lets spawn_agent run.
// - It fires PreModelRequest before each model request, with agent_id and agent_type in an
//   agent. So the step limit counts a step at the start of the next one: PreToolUse appends
//   one line per call of the step, and PreModelRequest reads the lines of the step before it.
// - It reads the same deny as Claude Code on stdout and sends the reason to the model as the
//   tool's output. Codex has no rule that denies a write, so decide of tool-guard.cjs
//   runs reports-guard.cjs, as on Claude Code.
// - It runs every hook in the folder of the session (core/src/hook_runtime.rs:264-269,
//   hooks/src/engine/command_runner.rs:281 of Codex 0.167.2), which is the working folder.
//   The cwd of a call's input is the folder that the model gives a shell call
//   (core/src/tools/handlers/unified_exec/exec_command.rs:349-364), so it is no root.
// - Every role can run apply_patch, whatever its file lists, so no agent is read-only.
// - An agent's name is the name of a role that the composed home defines, as a regular file
//   <home>/codex/agents/<name>.toml, where qory writes each role.
// - It sends mcp__, the server id, __ and the tool name as tool_name (source of rust-v0.169.0).
// - It starts a hook through the shell of the system.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const calls = require('./tool-calls.cjs');
const { AGENT_NAME } = require('./step-limit.cjs');

// The read tools of the qory review server, which a reviewer session allows by exact name.
const REVIEW_MCP = ['read_file', 'list_directory', 'search_in_files']
  .map((one) => `mcp__qory_review__${one}`);

// agentName returns the name of the role type in the composed home, read with stat, as
// fs.statSync with throwIfNoEntry false reads it, or null when home defines no such role. The
// name of a role has the form of AGENT_NAME, as it becomes a part of the path of its file.
function agentName(type, home, stat) {
  if (typeof home !== 'string' || !path.isAbsolute(home) || !AGENT_NAME.test(type)) return null;
  const role = stat(path.join(home, 'codex', 'agents', `${type}.toml`));
  return role && role.isFile() ? type : null;
}

// The inputs of Codex for the conformance suite of the harness source, which runs each rule of
// the guard and the step limit through tool-guard-codex.cjs.
const fixtures = {
  // who returns the fields of the input of an agent of type type, or of the main session with
  // no type, in the working folder cwd. index tells agents of one session apart, and session
  // sessions apart.
  who: (type, { index = 0, session = 0, cwd } = {}) => ({
    session_id: `01a1df95-ebfe${session ? session : ''}`, turn_id: 'turn-1', cwd, model: 'gpt-5.5',
    ...(type ? { agent_id: `01a1df95-000${index}`, agent_type: type } : {}) }),
  // named returns who of the agent name of the harness: a role whose file qory writes in the
  // composed home, which named writes here.
  named(name, home, options) {
    const role = path.join(home, 'codex', 'agents', `${name}.toml`);
    fs.mkdirSync(path.dirname(role), { recursive: true });
    fs.writeFileSync(role, `name = "${name}"\n`);
    return fixtures.who(name, options);
  },
  read: (file) => ({ tool_name: 'Bash', tool_input: { command: `cat ${file}` },
    tool_use_id: 'call_r' }),
  write: (file) => ({ tool_name: 'apply_patch', tool_use_id: 'call_w',
    tool_input: { command: `*** Begin Patch\n*** Add File: ${file}\n+x\n*** End Patch\n` } }),
  shell: (command) => ({ tool_name: 'Bash', tool_input: { command }, tool_use_id: 'call_b' }),
  // look returns a call of a read tool that a reviewer session allows, and other one of a tool
  // that it denies. Codex has no agent in the background, so there is no fixture agent.
  look: (file) => ({ tool_name: REVIEW_MCP[0], tool_input: { path: file },
    tool_use_id: 'call_l' }),
  other: () => ({ tool_name: 'web_search', tool_input: { query: 'x' }, tool_use_id: 'call_o' }),
  // step runs one step of who with calls through hook, which runs the entry file on an input
  // and returns its deny reason or null, and returns the reason of each call.
  step(hook, who, calls) {
    const start = hook({ ...who, hook_event_name: 'PreModelRequest' });
    if (start !== null) throw new Error(`PreModelRequest printed a deny: ${start}`);
    return calls.map((one) => hook({ ...who, hook_event_name: 'PreToolUse',
      permission_mode: 'bypassPermissions', ...one }));
  },
  reasonOf: calls.reasonOf,
};

// shortcut: call, event and the tool tables of tool-calls.cjs list the tools and the step
// events of Claude Code and of Codex, as the guard read them on both runtimes before the
// runtime adapters; narrow them to the tools of this runtime when a change of the guard's
// decisions on the other runtime's names is approved.
module.exports = {
  event: calls.event,
  call: calls.call,
  stepModel: 'request',
  stepCalls: calls.stepCalls,
  // The folder from which the relative paths of a call resolve, and the id of the session.
  cwd: (input) => input.cwd,
  session: (input) => input.session_id,
  agent: (input) => (typeof input.agent_id === 'string' && input.agent_id !== ''
    ? { id: input.agent_id, type: input.agent_type } : null),
  agentName,
  // start is the folder that the hook process runs in.
  root: (env, start) => start,
  rootSource: { cwd: true },
  deny: calls.deny,
  pass: calls.pass,
  // The tools of a reviewer session: those of tool-calls.cjs and the read tools of the qory
  // review server.
  reviewTools: [...calls.REVIEW_TOOLS, ...REVIEW_MCP],
  reviewNote: ` On Codex it allows ${REVIEW_MCP.join(', ')}.`,
  // Every role can run apply_patch, so no agent is read-only.
  writingTools: null,
  reportTool: null,
  hookShell: 'sh',
  fixtures,
};
