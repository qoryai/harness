// The readers of result files, by format: the format of a result file, as check-commands.json
// and the build plan state it, picks the reader whose counts(text) judge reads. counts returns
// null when text is not that format, else { tests, failed, skipped, failures, cases,
// mismatch }, as lib/junit.cjs lists. A new format is a new entry of READERS. No reader is
// loaded from a module.
'use strict';

const READERS = new Map([
  ['junit', require('./junit.cjs')],
]);

// FORMATS lists the formats that have a reader, which the enum of result.format in
// schemas/check-commands.schema.json lists too.
const FORMATS = Object.freeze([...READERS.keys()]);

// readerOf returns the reader of format, or null when format has none.
const readerOf = (format) => READERS.get(format) || null;

module.exports = { FORMATS, readerOf };
