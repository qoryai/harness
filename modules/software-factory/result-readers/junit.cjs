// The reader of JUnit XML, the form that most test runners write. lib/junit.cjs beside it
// reads the file. vitest skips each test of a file whose beforeAll throws, so a failure can
// skip the other tests of its file.
'use strict';

const { counts } = require('./lib/junit.cjs');

module.exports = { name: 'JUnit XML', empty: 'has no testsuite element', failureSkipsFile: true,
  counts };
