// The reader of the output of `go test -json`: one JSON event per line. Each test or subtest,
// such as TestA/b, whose run ends in a pass, fail or skip event counts as one test, as go test
// counts it, so a test whose subtest fails fails too. classname is the package, and file is
// null, as the events have no file. A line that is no event, or a test that starts and has no
// end, is a mismatch.
'use strict';

const ENDS = { pass: 'passed', fail: 'failed', skip: 'skipped' };

// counts returns { tests, failed, skipped, failures, cases, mismatch } of text, as
// lib/result-readers.cjs of the skill running-a-software-workflow lists them, or null when
// text has no event.
function counts(text) {
  const out = { tests: 0, failed: 0, skipped: 0, failures: [], cases: [], mismatch: null };
  const running = new Map();
  let events = 0;
  for (const [at, line] of text.split('\n').entries()) {
    if (!line.trim()) continue;
    let event = null;
    try {
      event = JSON.parse(line);
    } catch {
      // Not JSON: a mismatch, below.
    }
    if (!event || typeof event !== 'object' || typeof event.Action !== 'string') {
      if (!out.mismatch) out.mismatch = `line ${at + 1} is no event of go test -json`;
      continue;
    }
    events += 1;
    if (typeof event.Test !== 'string') continue;
    const classname = typeof event.Package === 'string' ? event.Package : null;
    const key = `${classname || ''}\n${event.Test}`;
    if (event.Action === 'run') running.set(key, (running.get(key) || 0) + 1);
    const state = ENDS[event.Action];
    if (!state) continue;
    running.set(key, (running.get(key) || 0) - 1);
    out.tests += 1;
    if (state === 'failed') {
      out.failed += 1;
      out.failures.push({ name: event.Test, file: null, classname, key, message: '' });
    } else if (state === 'skipped') {
      out.skipped += 1;
    }
    out.cases.push({ key, state, file: null, classname });
  }
  if (!events) return null;
  const open = [...running].find(([, count]) => count > 0);
  if (open && !out.mismatch) {
    out.mismatch = `the test ${open[0].split('\n')[1]} started and has no pass, fail or skip`;
  }
  return out;
}

module.exports = { name: 'go test -json output', empty: 'has no go test -json event',
  counts };
