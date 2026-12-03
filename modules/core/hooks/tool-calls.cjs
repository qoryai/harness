// The reader of hook inputs that runtime adapters share: the tool tables, call, the step
// events, the calls of a step end, the deny and the pass of a PreToolUse hook that reads JSON
// on stdout, and reasonOf for the fixtures of the conformance suite. A runtime adapter
// runtime-<name>.cjs exports these when its runtime sends and reads the same fields; this
// file's name does not match runtime-*.cjs, so the suite and scripts/hook-commands.js read
// no runtime adapter here.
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
// agent. Agent and Task have the key run_in_background.
const PATCH_TOOLS = ['apply_patch'];
const SHELL_TOOLS = ['Bash'];
const AGENT_TOOLS = ['Agent', 'Task', 'spawn_agent'];
// The tools of a reviewer session besides the report write and the shell: the read tools and
// two tools that only plan.
const REVIEW_TOOLS = ['Read', 'Grep', 'Glob', 'Skill', 'TodoWrite', 'update_plan'];
// The tools whose presence in an agent's `tools` key make it an agent that may write.
const WRITING_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash', 'apply_patch'];
// The hook events of a step: PostToolBatch ends a step with its calls in tool_calls, and
// PreModelRequest starts a step. Any other event is a call.
const STEP_EVENTS = { PostToolBatch: 'stepEnd', PreModelRequest: 'stepStart' };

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

// event returns stepEnd, stepStart or call, the event of the hook's input.
const event = (input) => (Object.hasOwn(STEP_EVENTS, input.hook_event_name)
  ? STEP_EVENTS[input.hook_event_name] : 'call');

// stepCalls returns the calls that a step end lists.
const stepCalls = (input) => (Array.isArray(input.tool_calls) ? input.tool_calls : []);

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

module.exports = { REVIEW_TOOLS, WRITING_TOOLS, call, event, stepCalls, deny, pass, reasonOf };
