// The reader of TAP, the Test Anything Protocol, versions 13 and 14. Each test point at the
// start of a line, "ok" or "not ok", counts as one test; an indented subtest counts in its
// parent's point, and so does a YAML block. A point with the directive SKIP or TODO is a skip.
// The name is the description of the point, and TAP has no class and no file, so both are
// null. A file with no plan line 1..N, a plan that counts other points, or a Bail out! is a
// mismatch.
'use strict';

const POINT = /^(not )?ok\b\s*(\d+)?\s*(?:-\s*)?(.*)$/;
// The directive at the end of a point: a # with no backslash before it, then SKIP or TODO.
const DIRECTIVE = /(?:^|\s)(?<!\\)#\s*(skip|todo)\S*.*$/i;
const PLAN = /^1\.\.(\d+)\b/;

// counts returns { tests, failed, skipped, failures, cases, mismatch } of text, as
// lib/result-readers.cjs of the skill running-a-software-workflow lists them, or null when
// text has neither a plan nor a test point.
function counts(text) {
  const out = { tests: 0, failed: 0, skipped: 0, failures: [], cases: [], mismatch: null };
  let plan = null;
  let bail = false;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (line.startsWith('Bail out!')) bail = true;
    const planned = PLAN.exec(line);
    if (planned) plan = Number(planned[1]);
    const point = POINT.exec(line);
    if (!point) continue;
    const skip = DIRECTIVE.test(point[3]);
    const name = point[3].replace(DIRECTIVE, '').trim() || point[2] || '';
    const state = skip ? 'skipped' : point[1] ? 'failed' : 'passed';
    out.tests += 1;
    if (state === 'failed') {
      out.failed += 1;
      out.failures.push({ name, file: null, classname: null, key: name, message: '' });
    } else if (state === 'skipped') {
      out.skipped += 1;
    }
    out.cases.push({ key: name, state, file: null, classname: null });
  }
  if (plan === null && !out.tests) return null;
  if (bail) out.mismatch = 'the file has a Bail out! line';
  else if (plan === null) out.mismatch = 'the file has no plan line 1..N';
  else if (plan !== out.tests) {
    out.mismatch = `the plan line counts ${plan} tests, and the file has ${out.tests} test points`;
  }
  return out;
}

module.exports = { name: 'TAP', empty: 'has no plan line and no test point', counts };
