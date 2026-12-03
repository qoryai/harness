// The runtime adapter of Codex. tool-guard-codex.cjs passes it to run of tool-guard.cjs, and
// end-gate-codex.cjs to rootOf of step-limit.cjs; tool-guard.cjs lists the members that an
// adapter exports. The shared code reads these facts of Codex from this file:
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

// The tools that write a file, each with the form of its write and the keys of its input that
// contain a path: form file writes the whole file, edit changes a part of it.
// shortcut: the tables list the tools of Claude Code and of Codex, as the guard read them on
// both runtimes before the adapters; narrow each to the tools of its runtime when a change of
// the guard's decisions on the other runtime's tool names is approved.
const FILE_TOOLS = {
  Write: { form: 'file', keys: ['file_path'] },
  Edit: { form: 'edit', keys: ['file_path'] },
  MultiEdit: { form: 'edit', keys: ['file_path'] },
  NotebookEdit: { form: 'edit', keys: ['notebook_path'] },
};
// The tool that writes a patch in its key command, the shell tool and the tools that start an
// agent. Agent and Task have the key run_in_background.
const PATCH_TOOLS = ['apply_patch'];
const SHELL_TOOLS = ['Bash'];
const AGENT_TOOLS = ['Agent', 'Task', 'spawn_agent'];
// The read tools of the qory review server, which a reviewer session allows by exact name.
const REVIEW_MCP = ['read_file', 'list_directory', 'search_in_files']
  .map((one) => `mcp__qory_review__${one}`);
// The tools of a reviewer session besides the report write and the shell: the read tools, two
// tools that only plan, and the read tools of the qory review server.
const REVIEW_TOOLS = ['Read', 'Grep', 'Glob', 'Skill', 'TodoWrite', 'update_plan', ...REVIEW_MCP];
// The form of the name of a role, which becomes a part of the path of its file.
const ROLE = /^[a-z0-9][a-z0-9-]{0,63}$/;

// call returns the call of input as the shared code reads it.
function call(input) {
  const name = input.tool_name;
  const args = input.tool_input !== null && typeof input.tool_input === 'object'
    ? input.tool_input : {};
  // The tool's name and its input as the hook got them, and the id of the call.
  const call = { name, input: input.tool_input, id: input.tool_use_id };
  if (Object.hasOwn(FILE_TOOLS, name)) {
    const { form, keys } = FILE_TOOLS[name];
    return { ...call, kind: 'write', form, paths: keys.map((key) => args[key])
      .filter((one) => typeof one === 'string' && one !== '') };
  }
  if (PATCH_TOOLS.includes(name)) {
    return { ...call, kind: 'write', form: 'patch', patch: args.command || '' };
  }
  if (SHELL_TOOLS.includes(name)) return { ...call, kind: 'shell', command: args.command };
  if (AGENT_TOOLS.includes(name)) {
    return { ...call, kind: 'agent',
      background: args.run_in_background === true || args.run_in_background === 'true' };
  }
  return { ...call, kind: 'other' };
}

// agentName returns the name of the role type in the composed home, read with stat, as
// fs.statSync with throwIfNoEntry false reads it, or null when home defines no such role.
function agentName(type, home, stat) {
  if (typeof home !== 'string' || !path.isAbsolute(home) || !ROLE.test(type)) return null;
  const role = stat(path.join(home, 'codex', 'agents', `${type}.toml`));
  return role && role.isFile() ? type : null;
}

// deny returns what the hook prints to deny a call with reason.
const deny = (reason) => ({ exitCode: 0, stdout: `${JSON.stringify({ hookSpecificOutput: {
  hookEventName: 'PreToolUse', permissionDecision: 'deny',
  permissionDecisionReason: reason } })}\n` });

// The inputs of Codex for the conformance suite of the harness source, which runs each rule of
// the guard and the step limit through tool-guard-codex.cjs.
const fixtures = {
  // who returns the fields of the input of an agent of type type, or of the main session with
  // no type, in the working folder cwd. index tells agents of one session apart.
  who: (type, { index = 0, cwd } = {}) => ({ session_id: '01a1df95-ebfe', turn_id: 'turn-1',
    cwd, model: 'gpt-5.5',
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
  // step runs one step of who with calls through hook, which runs the entry file on an input
  // and returns its deny reason or null, and returns the reason of each call.
  step(hook, who, calls) {
    const start = hook({ ...who, hook_event_name: 'PreModelRequest' });
    if (start !== null) throw new Error(`PreModelRequest printed a deny: ${start}`);
    return calls.map((one) => hook({ ...who, hook_event_name: 'PreToolUse',
      permission_mode: 'bypassPermissions', ...one }));
  },
  // reasonOf returns the deny reason of what the entry file printed, or null for no output,
  // and throws on any other output or exit status.
  reasonOf({ status, stdout }) {
    if (status !== 0) throw new Error(`The hook exited with ${status}.`);
    if (stdout === '') return null;
    const out = JSON.parse(stdout).hookSpecificOutput;
    if (!stdout.endsWith('}\n') || out.hookEventName !== 'PreToolUse' ||
      out.permissionDecision !== 'deny' || typeof out.permissionDecisionReason !== 'string') {
      throw new Error(`The hook printed no deny of Codex: ${stdout}`);
    }
    return out.permissionDecisionReason;
  },
};

module.exports = {
  event: (input) => (input.hook_event_name === 'PreModelRequest' ? 'stepStart' : 'call'),
  call,
  stepModel: 'request',
  // The folder from which the relative paths of a call resolve, and the id of the session.
  cwd: (input) => input.cwd,
  session: (input) => input.session_id,
  agent: (input) => (typeof input.agent_id === 'string' && input.agent_id !== ''
    ? { id: input.agent_id, type: input.agent_type } : null),
  agentName,
  identity: 'named',
  // start is the folder that the hook process runs in.
  root: (env, start) => start,
  rootSource: { cwd: true },
  deny,
  pass: () => ({ exitCode: 0, stdout: '' }),
  reviewTools: REVIEW_TOOLS,
  reviewNote: ` On Codex it allows ${REVIEW_MCP.join(', ')}.`,
  // Every role can run apply_patch, so no agent is read-only.
  writingTools: null,
  reportTool: null,
  hookShell: 'sh',
  limitUnit: 'steps',
  fixtures,
};
