// The replay program of the demo surface browser-screens: lib/preflight-run.cjs of the skill
// running-a-software-workflow of software-factory, which reads its input as JSON on stdin.
// The hash of this folder in core's trusted-checks.json is the guard, and a copy with the same
// bytes in a module of the workspace passes it too. So the path starts at the modules folder
// that holds core, where moduleFiles of core's lib/registry.cjs finds this file, and never at
// the module that holds a copy: every copy runs the hashed skill folder of software-factory.
require(require('node:path').join(__dirname, '..', '..', 'software-factory', 'skills',
  'running-a-software-workflow', 'lib', 'preflight-run.cjs'));
