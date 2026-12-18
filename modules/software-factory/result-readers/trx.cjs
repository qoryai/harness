// The reader of TRX, the XML that `dotnet test --logger trx` writes. Each UnitTestResult
// element is a test: the outcome Passed passes, Failed, Error, Timeout and Aborted fail, and
// any other outcome, such as NotExecuted, is a skip. The name is its testName, and the
// classname the className of the TestMethod of its UnitTest, found by testId; TRX has no
// file, so file is null. A Counters element that counts more tests or failures than the
// UnitTestResult elements is a mismatch.
'use strict';

const { attributes, plain, startTag } =
  require('../skills/running-a-software-workflow/lib/junit.cjs');

const FAILED = new Set(['Failed', 'Error', 'Timeout', 'Aborted']);

// tags returns the attributes of each start tag of name in text, in order, as
// { name, attrs }; names is a list of element names.
function tags(text, names) {
  const out = [];
  const found = new RegExp(`<(${names.join('|')})(?=[\\s/>])`, 'g');
  for (let one = found.exec(text); one; one = found.exec(text)) {
    const from = one.index + one[0].length;
    const end = startTag(text, from);
    if (end === -1) break;
    out.push({ name: one[1], attrs: attributes(text.slice(from, end - 1)) });
    found.lastIndex = end;
  }
  return out;
}

// counts returns { tests, failed, skipped, failures, cases, mismatch } of raw, as
// lib/result-readers.cjs of the skill running-a-software-workflow lists them, or null when
// it has no TestRun element.
function counts(raw) {
  const text = plain(raw);
  if (!/<TestRun(?=[\s/>])/.test(text)) return null;
  const out = { tests: 0, failed: 0, skipped: 0, failures: [], cases: [], mismatch: null };
  const classes = new Map();
  let test = null;
  const found = tags(text, ['UnitTestResult', 'UnitTest', 'TestMethod', 'Counters']);
  for (const { name, attrs } of found) {
    if (name === 'UnitTest') test = attrs.id;
    if (name === 'TestMethod' && test !== null && attrs.className) {
      classes.set(test, attrs.className);
    }
  }
  for (const { attrs } of found.filter((one) => one.name === 'UnitTestResult')) {
    const classname = classes.get(attrs.testId) || null;
    const testName = attrs.testName || '';
    const key = `${classname || ''}\n${testName}`;
    const state = attrs.outcome === 'Passed' ? 'passed'
      : FAILED.has(attrs.outcome) ? 'failed' : 'skipped';
    out.tests += 1;
    if (state === 'failed') {
      out.failed += 1;
      out.failures.push({ name: testName, file: null, classname, key, message: '' });
    } else if (state === 'skipped') {
      out.skipped += 1;
    }
    out.cases.push({ key, state, file: null, classname });
  }
  const counters = found.find((one) => one.name === 'Counters');
  if (counters) {
    const number = (name) => (/^[0-9]+$/.test(counters.attrs[name] || '')
      ? Number(counters.attrs[name]) : 0);
    const stated = [['tests', number('total'), out.tests],
      ['failures', ['failed', 'error', 'timeout', 'aborted'].reduce((sum, one) =>
        sum + number(one), 0), out.failed]];
    const over = stated.find(([, counted, read]) => counted > read);
    if (over) {
      out.mismatch = `the Counters element counts ${over[1]} ${over[0]}, and the ` +
        `UnitTestResult elements count ${over[2]}`;
    }
  }
  return out;
}

module.exports = { name: 'TRX', empty: 'has no TestRun element', counts };
