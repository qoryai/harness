// The reader of the text that Rust's test harness writes on stable cargo, as `cargo test`
// prints it: each test binary prints "running N tests", a line "test <name> ... ok", FAILED
// or ignored per test, and "test result: ..." with its counts. An ignored test is a skip. The
// lines have no class and no file, so both are null. A run of tests with no "test result"
// line, or whose counts differ from its test lines, is a mismatch.
'use strict';

const RUNNING = /^running (\d+) tests?$/;
const TEST = /^test (.+) \.\.\. (ok|FAILED|ignored(?:, .*)?)$/;
const RESULT = /^test result: \S+\. (\d+) passed; (\d+) failed; (\d+) ignored;/;

const testWords = (count) => `${count} ${count === 1 ? 'test' : 'tests'}`;

// counts returns { tests, failed, skipped, failures, cases, mismatch } of text, as
// lib/result-readers.cjs of the skill running-a-software-workflow lists them, or null when
// text has no line "running N tests".
function counts(text) {
  const out = { tests: 0, failed: 0, skipped: 0, failures: [], cases: [], mismatch: null };
  const fault = (words) => {
    if (!out.mismatch) out.mismatch = words;
  };
  let block = null;
  let runs = 0;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    const running = RUNNING.exec(line);
    if (running) {
      if (block) fault(`the run of ${testWords(block.stated)} has no test result line`);
      block = { stated: Number(running[1]), ok: 0, failed: 0, ignored: 0 };
      runs += 1;
      continue;
    }
    const test = block && TEST.exec(line);
    if (test) {
      const name = test[1];
      const state = test[2] === 'ok' ? 'passed' : test[2] === 'FAILED' ? 'failed' : 'skipped';
      block[{ passed: 'ok', failed: 'failed', skipped: 'ignored' }[state]] += 1;
      out.tests += 1;
      if (state === 'failed') {
        out.failed += 1;
        out.failures.push({ name, file: null, classname: null, key: name, message: '' });
      } else if (state === 'skipped') {
        out.skipped += 1;
      }
      out.cases.push({ key: name, state, file: null, classname: null });
      continue;
    }
    const result = block && RESULT.exec(line);
    if (result) {
      const [passed, failed, ignored] = result.slice(1).map(Number);
      if (passed !== block.ok || failed !== block.failed || ignored !== block.ignored) {
        fault(`a test result line counts ${passed} passed, ${failed} failed and ${ignored} ` +
          `ignored, and its test lines count ${block.ok}, ${block.failed} and ${block.ignored}`);
      }
      block = null;
    }
  }
  if (!runs) return null;
  if (block) fault(`the run of ${testWords(block.stated)} has no test result line`);
  return out;
}

module.exports = { name: 'Rust test output', empty: 'has no line "running N tests"', counts };
