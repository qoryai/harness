// The helpers that a parser plugin (the folder parsers of a module) gets in its dump, so that a
// plugin is one file: layout, jsonLayout and shellComments of lib/layout.cjs; plainBy, ascii and
// IGNORABLE_PYTHON of lib/text-deny.cjs; argumentOf of lib/display-positions.cjs; and firstLine.
'use strict';

const { layout, jsonLayout, shellComments } = require('./layout.cjs');
const { plainBy, ascii, IGNORABLE_PYTHON } = require('./text-deny.cjs');
const { argumentOf } = require('./display-positions.cjs');

// firstLine returns the first line of text that has a character, cut to 100 characters, with
// each of names written as <wrapper>.
function firstLine(text, names) {
  let line = text.trim().split('\n')[0] || '';
  for (const name of names) line = line.split(name).join('<wrapper>');
  return line.replace(/^.*?: line \d+: /, '').slice(0, 100);
}

module.exports = Object.freeze({ layout, jsonLayout, shellComments, plainBy, ascii,
  IGNORABLE_PYTHON, argumentOf, firstLine });
