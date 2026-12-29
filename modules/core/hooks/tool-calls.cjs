// The reader of hook inputs that runtime adapters share: the tool tables, call, the step
// events, the deny and the pass of a PreToolUse hook that reads JSON on stdout, the form of an
// agent's name, and reasonOf for the fixtures of the conformance suite. A runtime adapter
// runtime-<name>.cjs exports these when its runtime sends and reads the same fields; this
// file's name does not match runtime-*.cjs, so the suite reads no runtime adapter here.
'use strict';

// The tools that write a file, each with the form of its write and the keys of its input that
// contain a path: form file writes the whole file, edit changes a part of it.
const FILE_TOOLS = {
  Write: { form: 'file', keys: ['file_path'] },
  Edit: { form: 'edit', keys: ['file_path'] },
  MultiEdit: { form: 'edit', keys: ['file_path'] },
  NotebookEdit: { form: 'edit', keys: ['notebook_path'] },
};
// The tool that writes a patch in its key command, the shell tool and the tools that start an
// agent. Agent and Task have the key run_in_background. startsAgent also takes spawn_agent of
// Codex, with the tool's namespace right before it, but no tool of an MCP server.
const PATCH_TOOLS = ['apply_patch'];
const SHELL_TOOLS = ['Bash'];
const AGENT_TOOLS = ['Agent', 'Task'];
const startsAgent = (name) => AGENT_TOOLS.includes(name) ||
  (/spawn_agent$/.test(name) && !name.startsWith('mcp__'));
// The hook events of a step: PostToolBatch ends a step, and PreModelRequest starts a step.
// Any other event is a call.
const STEP_EVENTS = { PostToolBatch: 'stepEnd', PreModelRequest: 'stepStart' };

// call returns the call of input as the shared code reads it.
function call(input) {
  const name = input.tool_name;
  const args = input.tool_input !== null && typeof input.tool_input === 'object'
    ? input.tool_input : {};
  // The tool's name and its input as the hook got them, and the id of the call.
  const call = { name, input: input.tool_input };
  if (Object.hasOwn(FILE_TOOLS, name)) {
    const { form, keys } = FILE_TOOLS[name];
    return { ...call, kind: 'write', form, paths: keys.map((key) => args[key])
      .filter((one) => typeof one === 'string' && one !== '') };
  }
  if (PATCH_TOOLS.includes(name)) {
    return { ...call, kind: 'write', form: 'patch', patch: args.command || '' };
  }
  if (SHELL_TOOLS.includes(name)) return { ...call, kind: 'shell', command: args.command };
  if (startsAgent(name)) {
    return { ...call, kind: 'agent',
      background: args.run_in_background === true || args.run_in_background === 'true' };
  }
  return { ...call, kind: 'other' };
}

// event returns stepEnd, stepStart or call, the event of the hook's input.
const event = (input) => (Object.hasOwn(STEP_EVENTS, input.hook_event_name)
  ? STEP_EVENTS[input.hook_event_name] : 'call');

// deny returns what the hook prints to deny a call with reason, and pass what lets it run.
const deny = (reason) => ({ exitCode: 0, stdout: `${JSON.stringify({ hookSpecificOutput: {
  hookEventName: 'PreToolUse', permissionDecision: 'deny',
  permissionDecisionReason: reason } })}\n` });
const pass = () => ({ exitCode: 0, stdout: '' });

// reasonOf returns the deny reason of what an entry file printed, or null for no output, and
// throws on any other output or exit status.
function reasonOf({ status, stdout }) {
  if (status !== 0) throw new Error(`The hook exited with ${status}.`);
  if (stdout === '') return null;
  const out = JSON.parse(stdout).hookSpecificOutput;
  if (!stdout.endsWith('}\n') || out.hookEventName !== 'PreToolUse' ||
    out.permissionDecision !== 'deny' || typeof out.permissionDecisionReason !== 'string') {
    throw new Error(`The hook printed no PreToolUse deny: ${stdout}`);
  }
  return out.permissionDecisionReason;
}

// The form of the name of an agent in the harness, as REPORT_NAME of tool-guard.cjs: the name
// becomes a part of the path of a file.
const AGENT_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

module.exports = { AGENT_NAME, call, event, deny, pass, reasonOf };
