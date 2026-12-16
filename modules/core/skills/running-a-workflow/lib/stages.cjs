// The stages where a work item taken in from a change request can start: `start_stage.from` of
// each process of process.yaml, which a module may ship at the top of its folder in
// <home>/modules, beside no skill.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { Missing, isObject, readFile } = require('./base.cjs');
const { foldersIn } = require('./module-folders.cjs');
const { pluginHome } = require('./plugin.cjs');

const PROCESS_FILE = 'process.yaml';

// A stage id, as $defs stage_id in contracts/harness/v1/process.schema.json of qory has it.
const STAGE_ID = /^st_[0-9a-hjkmnp-tv-z]{10}$/;

const KEY = /^([A-Za-z_][\w-]*): *(.*)$/;
const ITEM = /^-( |$)/;
const word = (text) => text.trim().replace(/^(["'])(.*)\1$/, '$2');
const listOf = (value) => (Array.isArray(value) ? value : []);

// scalar returns the value of a key: a list for a flow sequence of words, else the text.
function scalar(text) {
  const flow = /^\[(.*)\]$/.exec(text.trim());
  return flow ? flow[1].split(',').map(word).filter(Boolean) : word(text);
}

// block returns [value, next] for the block of YAML at lines[at], each { indent, text }, at
// indent: a list for a sequence, else an object of the keys of a mapping. A block scalar is
// '', and a line that is no key, with each line below it, counts for nothing. next is the
// index of the first line after the block.
// shortcut: a mapping in flow form is its text; replace this when a process uses one.
function block(lines, at, indent) {
  if (ITEM.test(lines[at].text)) {
    const list = [];
    while (at < lines.length && lines[at].indent === indent && ITEM.test(lines[at].text)) {
      const rest = lines[at].text.replace(/^- */, '');
      const inner = indent + lines[at].text.length - rest.length;
      if (!KEY.test(rest)) {
        list.push(scalar(rest));
        at += 1;
      } else {
        lines[at] = { indent: inner, text: rest };
        const [value, next] = block(lines, at, inner);
        list.push(value);
        at = next;
      }
    }
    return [list, at];
  }
  const map = {};
  while (at < lines.length && lines[at].indent === indent && !ITEM.test(lines[at].text)) {
    const [, key, value] = KEY.exec(lines[at].text) || [];
    at += 1;
    const next = lines[at];
    if (key !== undefined && value && !/^[|>]/.test(value)) map[key] = scalar(value);
    else if (key !== undefined && !value && next && (next.indent > indent ||
      (next.indent === indent && ITEM.test(next.text)))) {
      [map[key], at] = block(lines, at, next.indent);
    } else if (key !== undefined) map[key] = '';
    while (at < lines.length && lines[at].indent > indent) at += 1;
  }
  return [map, at];
}

// startIds returns { id, name } of each stage of text, a process.yaml, in `start_stage.from`
// of each process under process.processes, in order, named from the stage lists of the
// processes. An id of no stage is left out.
function startIds(text) {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() && !/^ *#/.test(line))
    .map((line) => ({ indent: /^ */.exec(line)[0].length, text: line.trim() }));
  if (!lines.length) return [];
  const [doc] = block(lines, 0, lines[0].indent);
  const processes = listOf(isObject(doc) && isObject(doc.process) && doc.process.processes)
    .filter(isObject);
  const names = new Map(processes.flatMap((one) => listOf(one.stages)).filter(isObject)
    .map((stage) => [stage.id, stage.name || stage.id]));
  return processes.flatMap((one) => listOf(isObject(one.start_stage) && one.start_stage.from))
    .filter((id) => STAGE_ID.test(id) && names.has(id))
    .map((id) => ({ id, name: names.get(id) }));
}

// startStages returns { id, name } of each stage where the work can start, as startIds finds
// them in the process.yaml of the modules in <home>/modules, in the order of the files, where
// home is the harness home that pluginHome finds from plugin. No home and no such stage are
// each a Missing: no id can be checked.
// shortcut: a stage that a workspace added to the process of the workspace is none of them;
// replace this when a session can read the process of its work item.
function startStages(plugin) {
  const home = pluginHome(plugin);
  if (!home) {
    throw new Missing('Run this verb in a session that qory launched: this checks.cjs is in ' +
      'no harness home.');
  }
  const stages = foldersIn(path.join(home, 'modules'))
    .map(({ folder }) => path.join(folder, PROCESS_FILE)).filter((file) => fs.existsSync(file))
    .flatMap((file) => startIds(readFile(file, file)));
  if (!stages.length) {
    throw new Missing(`Compose the harness with a module that has a ${PROCESS_FILE}.\n` +
      'No module of the harness has one with a stage where work can start.');
  }
  return stages;
}

module.exports = { STAGE_ID, startStages };
