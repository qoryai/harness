// The runtime adapter of Claude Code. tool-guard-claude.cjs passes it to run of tool-guard.cjs,
// and end-gate-claude.cjs to rootOf of end-gate.cjs; tool-guard.cjs lists the members that a
// runtime adapter exports. The shared code reads these facts of Claude Code from this file:
// - Claude Code runs the PreToolUse hook before each tool call, also in every agent of the
//   session, with agent_id and agent_type in the input of an agent's call. The main session's
//   input has no agent_id.
// - It fires PostToolBatch once per step, in an agent too, after the calls of the step, where
//   the guard releases the hold of the cache of the lock that a call of the step wrote.
// - It reads a deny as JSON on stdout, permissionDecision "deny", and sends
//   permissionDecisionReason to the model as the tool's error. With no output, the call runs.
// - It gives the project folder, the working folder of the session, as the hook's argument,
//   which the entry files set as CLAUDE_PROJECT_DIR.
// - An agent of the harness's plugin has the type harness:<name>. A bare name can also be an
//   agent of the working folder, so it has no name of the harness.
'use strict';

const calls = require('./tool-calls.cjs');

// The prefix of an agent of the harness's Claude Code plugin in agent_type.
const PLUGIN = 'harness:';

// The inputs of Claude Code for the conformance suite of the harness source, which runs each
// rule of the guard through tool-guard-claude.cjs.
const fixtures = {
  // who returns the fields of the input of an agent of type type, or of the main session with
  // no type, in the working folder cwd.
  who: (type, { cwd } = {}) => ({ session_id: 's-1', cwd,
    ...(type ? { agent_id: 'a380cc41002eba5f8', agent_type: type } : {}) }),
  // named returns who of the agent name of the harness, an agent of its Claude Code plugin.
  named: (name, home, options) => fixtures.who(`harness:${name}`, options),
  write: (file) => ({ tool_name: 'Write', tool_input: { file_path: file, content: 'x' },
    tool_use_id: 'toolu_w' }),
  edit: (file) => ({ tool_name: 'Edit', tool_use_id: 'toolu_e',
    tool_input: { file_path: file, old_string: 'x', new_string: 'y' } }),
  shell: (command) => ({ tool_name: 'Bash', tool_input: { command }, tool_use_id: 'toolu_b' }),
  // agent returns a call that starts an agent, in the background when background is true.
  agent: (background) => ({ tool_name: 'Agent', tool_use_id: 'toolu_a',
    tool_input: { subagent_type: 'worker', prompt: 'x', run_in_background: background } }),
  // args returns the arguments of the entry file after its path: the settings give the project
  // folder root.
  args: (root) => [root],
  // step runs one step of who with calls through hook, which runs the entry file on an input
  // and returns its deny reason or null, and returns the reason of each call.
  step(hook, who, calls) {
    const reasons = calls.map((one) => hook({ ...who, hook_event_name: 'PreToolUse', ...one }));
    const end = hook({ ...who, hook_event_name: 'PostToolBatch',
      tool_calls: calls.map((one) => ({ ...one, tool_response: 'ok' })) });
    if (end !== null) throw new Error(`PostToolBatch printed a deny: ${end}`);
    return reasons;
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
  // The folder from which the relative paths of a call resolve, and the id of the session.
  cwd: (input) => input.cwd,
  session: (input) => input.session_id,
  agent: (input) => (typeof input.agent_id === 'string' && input.agent_id !== ''
    ? { id: input.agent_id, type: input.agent_type } : null),
  agentName: (type) => (type.startsWith(PLUGIN) ? type.slice(PLUGIN.length) : null),
  root: (env) => env.CLAUDE_PROJECT_DIR,
  rootSource: { env: 'CLAUDE_PROJECT_DIR' },
  deny: calls.deny,
  pass: calls.pass,
  fixtures,
};
