// The replay program of the demo surface browser-screens: lib/preflight-run.cjs of the skill
// running-a-software-workflow of software-factory, which reads its input as JSON on stdin.
// The hash of this folder in core's trusted-checks.json is the guard, and a copy with the same
// bytes in a module of the workspace passes it too. So the path starts at the modules folder
// that holds core, where moduleFiles of core's lib/registry.cjs finds this file, and never at
// the module that holds a copy: every copy runs the skill folder of software-factory. A module
// of the workspace may itself be named software-factory, so the skill runs only when the hash
// of its folder is in core's list too; else the stub throws and exits 1, as for a missing file.
const path = require('node:path');

const modules = path.join(__dirname, '..', '..');
const { readTrusted, treeHash } = require(path.join(modules, 'core', 'skills',
  'running-a-workflow', 'lib', 'registry.cjs'));
const skill = path.join(modules, 'software-factory', 'skills', 'running-a-software-workflow');
if (!readTrusted().includes(treeHash(skill))) {
  throw new Error('The skill running-a-software-workflow of the module software-factory is ' +
    'not the one that the harness trusts.');
}
require(path.join(skill, 'lib', 'preflight-run.cjs'));
