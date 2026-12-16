// The readers of result files, by format: the format of a result file, as check-commands.json
// states it, picks the reader that judge of lib/runner.cjs reads the file with. Each reader
// has name, the name of the format in a finding; empty, the words for a file in which counts
// finds no result; and counts(text), which returns null for such a file, else { tests,
// failed, skipped, failures, cases, mismatch }, as lib/junit.cjs lists. The file of a failure
// may be null, and then no failed test runs again alone. The file of a case may be null, and
// then a probe of a check under a {folder} row proves nothing, as it cannot tell the check's
// tests from the others of the folder. The message of a failure and the classname of a case
// may be missing: the line of the skips after a failure then has no cause, and a skip with
// neither file nor classname is a skip. A new format is a new entry of READERS. No reader is
// loaded from a module.
'use strict';

const junit = require('./junit.cjs');

const READERS = new Map([
  ['junit', Object.freeze({ name: 'JUnit XML', empty: 'has no testsuite element',
    counts: junit.counts })],
]);

// FORMATS lists the formats that have a reader, which the enum of result.format in
// schemas/check-commands.schema.json lists too, and so does the enum of the format of a check
// in schemas/acceptance-lock.schema.json and process.yaml.
const FORMATS = Object.freeze([...READERS.keys()]);

// readerOf returns the reader of format, or null when format has none.
const readerOf = (format) => READERS.get(format) || null;

module.exports = { FORMATS, readerOf };
