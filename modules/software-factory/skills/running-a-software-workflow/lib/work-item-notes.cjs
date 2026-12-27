// The notes of the work item, for the checks that read what a member wrote or picked.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

module.exports = (lib) => {
  const { isObject, lockCache, qoryPath, QORY_READ_MS } = lib;

  // The most bytes that the check reads from `work-item show` or notes.json, as fixes.cjs
  // of running-a-workflow reads `work-item show`.
  const NOTES_BYTES = 4 * 1024 * 1024;

  // fromShow returns notes[] of `<qory> work-item show`, or { why }. context.spawn, when set,
  // replaces spawnSync. In a run, it reads the work item through the cache of
  // lib/lock-cache.cjs of core.
  function fromShow(context) {
    const qory = qoryPath();
    const read = () => {
      const ran = (context.spawn || childProcess.spawnSync)(qory, ['work-item', 'show'],
        { env: process.env, encoding: 'utf8', timeout: QORY_READ_MS, maxBuffer: NOTES_BYTES });
      let item = null;
      try {
        item = ran.error || ran.status !== 0 ? null : JSON.parse(ran.stdout);
      } catch {
        item = null;
      }
      return { ran, item };
    };
    const { ran: show, item } = lockCache.workItem(lockCache.ioOf(context), 'check', read);
    if (show.error) return { why: `${qory} work-item show could not run: ${show.error.message}` };
    if (show.signal) return { why: `${qory} work-item show stopped with ${show.signal}` };
    if (show.status !== 0) return { why: `${qory} work-item show exited with ${show.status}` };
    if (!isObject(item)) return { why: `${qory} work-item show printed no JSON object` };
    if (!Array.isArray(item.notes)) return { why: `${qory} work-item show printed no list notes` };
    return { notes: item.notes };
  }

  // fromFile returns the list in notes.json of the working folder of the push check, or
  // { why }.
  function fromFile(folder) {
    if (!folder) return { why: 'the check has no working folder' };
    const file = path.join(folder, 'notes.json');
    let data;
    try {
      if (fs.statSync(file).size > NOTES_BYTES) return { why: 'notes.json is over 4 MiB' };
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      if (error instanceof SyntaxError) return { why: 'notes.json is no JSON' };
      return { why: error.code === 'ENOENT' ? 'notes.json is missing'
        : `notes.json cannot be read: ${error.code || error.message}` };
    }
    return Array.isArray(data) ? { notes: data } : { why: 'notes.json is no list' };
  }

  // workItemNotes returns { notes }, the list notes[] of the work item, for a check of context,
  // or { why }. A push check reads notes.json in its working folder, and a check in a session
  // reads `<qory> work-item show`. end --offline runs no command, so it reads none.
  function workItemNotes(context) {
    if (context.mode === 'push') return fromFile(context.workingFolder);
    if (context.offline) return { why: 'end --offline reads no notes' };
    return fromShow(context);
  }

  return { workItemNotes };
};
