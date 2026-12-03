// The runtime adapter of Claude Code. tool-guard-claude.cjs passes it to run of tool-guard.cjs,
// and end-gate-claude.cjs to rootOf of step-limit.cjs; tool-guard.cjs lists the members that an
// adapter exports. The shared code reads these facts of Claude Code from this file:
// - Claude Code runs the PreToolUse hook before each tool call, also in every agent of the
//   session, with agent_id and agent_type in the input of an agent's call. The main session's
//   input has no agent_id.
// - It fires PostToolBatch once per step, in an agent too, with tool_calls: every call of the
//   step, a call that the guard denied included. A step that only returns the report fires
//   it; a last step with text alone fires none. So the step limit counts a step at its end,
//   and a write that the guard denied, by its tool_use_id, does not reset the count.
// - It reads a deny as JSON on stdout, permissionDecision "deny", and sends
//   permissionDecisionReason to the model as the tool's error. With no output, the call runs.
// - It sets CLAUDE_PROJECT_DIR, the working folder of the session, for each hook.
// - An agent of the harness's plugin has the type harness:<name>. A bare name can also be an
//   agent of the working folder, so it has no name of the harness.
// - It starts a hook through the shell of the system.
'use strict';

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
// The tools of a reviewer session besides the report write and the shell: the read tools and
// two tools that only plan.
const REVIEW_TOOLS = ['Read', 'Grep', 'Glob', 'Skill', 'TodoWrite', 'update_plan'];
// The tools whose presence in an agent's `tools` key make it an agent that may write.
const WRITING_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash', 'apply_patch'];
// The prefix of an agent of the harness's Claude Code plugin in agent_type.
const PLUGIN = 'harness:';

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

// deny returns what the hook prints to deny a call with reason.
const deny = (reason) => ({ exitCode: 0, stdout: `${JSON.stringify({ hookSpecificOutput: {
  hookEventName: 'PreToolUse', permissionDecision: 'deny',
  permissionDecisionReason: reason } })}\n` });

// The inputs of Claude Code for the conformance suite of the harness source, which runs each
// rule of the guard and the step limit through tool-guard-claude.cjs.
const fixtures = {
  // who returns the fields of the input of an agent of type type, or of the main session with
  // no type, in the working folder cwd. index tells agents of one session apart.
  who: (type, { index = 0, cwd } = {}) => ({ session_id: 's-1', cwd,
    ...(type ? { agent_id: `a380cc41002eba5f${8 + index}`, agent_type: type } : {}) }),
  // named returns who of the agent name of the harness, an agent of its Claude Code plugin.
  named: (name, home, options) => fixtures.who(`harness:${name}`, options),
  read: (file) => ({ tool_name: 'Read', tool_input: { file_path: file }, tool_use_id: 'toolu_r' }),
  write: (file) => ({ tool_name: 'Write', tool_input: { file_path: file, content: 'x' },
    tool_use_id: 'toolu_w' }),
  shell: (command) => ({ tool_name: 'Bash', tool_input: { command }, tool_use_id: 'toolu_b' }),
  // step runs one step of who with calls through hook, which runs the entry file on an input
  // and returns its deny reason or null, and returns the reason of each call.
  step(hook, who, calls) {
    const reasons = calls.map((one) => hook({ ...who, hook_event_name: 'PreToolUse', ...one }));
    const end = hook({ ...who, hook_event_name: 'PostToolBatch',
      tool_calls: calls.map((one) => ({ ...one, tool_response: 'ok' })) });
    if (end !== null) throw new Error(`PostToolBatch printed a deny: ${end}`);
    return reasons;
  },
  // reasonOf returns the deny reason of what the entry file printed, or null for no output,
  // and throws on any other output or exit status.
  reasonOf({ status, stdout }) {
    if (status !== 0) throw new Error(`The hook exited with ${status}.`);
    if (stdout === '') return null;
    const out = JSON.parse(stdout).hookSpecificOutput;
    if (!stdout.endsWith('}\n') || out.hookEventName !== 'PreToolUse' ||
      out.permissionDecision !== 'deny' || typeof out.permissionDecisionReason !== 'string') {
      throw new Error(`The hook printed no deny of Claude Code: ${stdout}`);
    }
    return out.permissionDecisionReason;
  },
};

module.exports = {
  event: (input) => (input.hook_event_name === 'PostToolBatch' ? 'stepEnd' : 'call'),
  call,
  stepModel: 'batch',
  stepCalls: (input) => (Array.isArray(input.tool_calls) ? input.tool_calls : []),
  // The folder from which the relative paths of a call resolve, and the id of the session.
  cwd: (input) => input.cwd,
  session: (input) => input.session_id,
  agent: (input) => (typeof input.agent_id === 'string' && input.agent_id !== ''
    ? { id: input.agent_id, type: input.agent_type } : null),
  agentName: (type) => (type.startsWith(PLUGIN) ? type.slice(PLUGIN.length) : null),
  identity: 'named',
  root: (env) => env.CLAUDE_PROJECT_DIR,
  rootSource: { env: 'CLAUDE_PROJECT_DIR' },
  deny,
  pass: () => ({ exitCode: 0, stdout: '' }),
  reviewTools: REVIEW_TOOLS,
  reviewNote: '',
  writingTools: WRITING_TOOLS,
  reportTool: 'Write',
  hookShell: 'sh',
  limitUnit: 'steps',
  fixtures,
};
