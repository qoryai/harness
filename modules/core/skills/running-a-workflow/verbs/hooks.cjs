// hooks: runs the workflow hooks at one point inside a session, as hooks.json of the harness
// home lists them, and adds a record of each to .reports/hooks-<session>.json of the artifact
// folder, in the form of the records that qory writes for the hooks at a session's start and
// end: { session, hooks: [record] }.
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { artifactFolder, plural, writeJson } = require('../lib/base.cjs');
const { hooksIn, recordsFile } = require('../lib/end.cjs');
const { pluginHome } = require('../lib/plugin.cjs');

// The most lines of a program's output that the verb prints.
const OUTPUT_LINES = 50;

// record returns the record of hook, with exit its program's exit status, -1 for none, and
// cause, why it is red, or null for a green hook. A red hook has one finding in the form of a
// review report's, with id f<red> and the texts that qory writes (cmd/hookrun.go, red). limit
// is the seconds of a hook that ran past its limit.
function record(hook, exit, cause, red, limit) {
  const base = { name: hook.name, index: hook.index, at: hook.at, kind: hook.kind,
    required: hook.required };
  const reviewer = `hook-${hook.index}`;
  if (cause === null) {
    return { ...base, verdict: 'green', exit_code: exit, reviewer, findings: [] };
  }
  let fix = `Change the work so that the hook ${hook.name} passes.`;
  let proof = `failing check: hook ${hook.name} exited ${exit}`;
  let point = `The hook ${hook.name} did not run: ${cause}.`;
  if (limit) {
    proof = `failing check: hook ${hook.name} ran past its limit of ${limit} seconds`;
    point = `The hook ${hook.name} failed: ${cause}.`;
  } else if (exit > 0) {
    point = `The hook ${hook.name} failed: ${cause}.`;
  } else {
    fix = hook.agent ? `Remove the agent hook ${hook.name} from the stack's hooks.`
      : `Run the hook ${hook.name} again in a run where it can start.`;
    proof += `: ${cause}`;
  }
  return { ...base, verdict: 'red', cause, exit_code: exit, reviewer, findings: [{
    id: `f${red}`, severity: hook.required ? 'blocking' : 'non-blocking',
    quote: hook.agent ? `agent: ${hook.agent}` : hook.run.join(' '), problem: cause, fix,
    proof, point,
  }] };
}

// runHook runs the program of hook in the working folder, with no shell, with PATH of the
// session and HOME=/tmp as its environment, as qory starts a hook, and returns [exit, cause,
// limit]. The program is the file that hook_program of the registry writes into folder, as the
// run pinned it before the session, so that no change of the session runs as the program.
// What the program changes in the working folder stays.
function runHook(io, hook, folder) {
  if (hook.agent) return [-1, 'agent hooks are not built yet'];
  const read = io.registry().hook_program;
  const program = read ? read(io, hook, folder) : { cause: 'no module reads hook programs' };
  if (program.cause) return [-1, program.cause];
  const done = spawnSync(program.file, hook.run.slice(1), {
    cwd: io.cwd, env: { PATH: io.env.PATH, HOME: '/tmp' }, encoding: 'utf8', maxBuffer: Infinity,
    timeout: hook.timeout_seconds * 1000,
  });
  const output = `${done.stdout || ''}${done.stderr || ''}`.trimEnd();
  if (output) io.err.write(`${output.split('\n').slice(-OUTPUT_LINES).join('\n')}\n`);
  if (done.error && done.error.code === 'ETIMEDOUT') {
    const limit = hook.timeout_seconds;
    return [-1, `it ran past its limit of ${limit} seconds`, limit];
  }
  // As qory does, the error goes into the output alone, and the cause is fixed.
  if (done.error) {
    io.err.write(`${done.error.message}\n`);
    return [-1, 'its program did not start'];
  }
  if (done.status !== 0) return [done.status ?? -1, `it exited with status ${done.status}`];
  return [0, null];
}

function hooks(io, point) {
  const at = hooksIn(pluginHome(io.plugin))
    .filter((hook) => hook.at === point && hook.point_at === 'inside');
  if (!at.length) {
    io.print([], `Ran no hook: hooks.json lists none inside the session at ${point}.`);
    return 0;
  }
  const session = Number(io.env.QORY_SESSION || 1);
  const file = recordsFile(artifactFolder(io), session);
  const records = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).hooks : [];
  let red = records.filter((one) => one.verdict === 'red').length;
  const findings = [];
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-'));
  try {
    for (const hook of at) {
      const [exit, cause, limit] = runHook(io, hook, folder);
      if (cause !== null) red += 1;
      records.push(record(hook, exit, cause, red, limit));
      if (cause !== null && hook.required) {
        findings.push(`Change the work so that the hook ${hook.name} passes.\n${cause}`);
      }
    }
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
  writeJson(file, { session, hooks: records });
  io.print(findings, `Ran ${plural(at.length, 'hook')} at ${point}: ` +
    `${findings.length} required red. The records are in .reports/${path.basename(file)}.`);
  return findings.length ? 1 : 0;
}

module.exports = {
  verbs: {
    hooks: {
      usage: ['hooks <point> [--inputs <file>]'],
      args(io, what, rest) {
        if (what && !rest.length) return null;
        return 'Give hooks the name of one hook point inside the session.';
      },
      run(io, what) {
        return hooks(io, what);
      },
    },
  },
};
