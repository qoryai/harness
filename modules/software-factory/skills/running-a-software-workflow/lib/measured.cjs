// What a locked check measured in the first run of Verify. A check of the criterion ac-N writes
// its result as one sentence to ac-N.txt, and a picture of it to ac-N-<n>.png, in the folder
// QORY_STEP_OUTPUT, which qory copies to first/<step id>/output/ of the step results, read-only
// for the session. The code under test can write there too, so matrix reads only the exact names
// of the criterion, follows no link, and leaves out a sentence with a key or a path of the
// machine, and a picture that is no PNG. A fault in a sentence or a picture changes no state.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { SCREENSHOT_MOST_BYTES, SCREENSHOT_MOST_FILES } = require('./capture.cjs');
const { readQory } = require('./repository-settings.cjs');
const { MAX_STEP_BYTES, regular } = require('./runner.cjs');
const secrets = require('./secrets.cjs');

// The name of the screenshot artifact of the pictures, the folder below the artifact folder
// that matrix copies them to, and a picture in both, with its criterion.
const CHECKS = 'checks';
const FOLDER = path.join('.reports', CHECKS);
const PICTURE = /^(ac-[1-9][0-9]{0,3})-[1-9][0-9]?\.png$/;
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

module.exports = (lib) => {
  const { isObject, paths, plainText } = lib;
  const { stepIds } = require('./second-run.cjs')(lib);

  // measured returns { text, pictures } of the criterion id from steps, the step results, and
  // checks, those of the record of the first run: the sentence of each of its checks, once each,
  // on one line, or '' for none, and the path of each picture, by check and number.
  function measured(io, context, steps, checks, id) {
    const ids = stepIds(checks);
    const folders = ids.filter((_, at) => checks[at].criterion === id)
      .map((step) => path.join(steps, 'first', step, 'output'));
    const shown = (text) => {
      if (!text || secrets.scanLine(text, secrets.secretValues(io.env))) return false;
      const found = [];
      paths({ context, did() {}, find: (line) => found.push(line) }, `${id}.txt`, null, text);
      return !found.length;
    };
    const texts = folders.map((folder) => regular(path.join(folder, `${id}.txt`), MAX_STEP_BYTES))
      .map((bytes) => (bytes ? plainText(bytes.toString('utf8')).replace(/\s+/g, ' ') : ''));
    const pictures = folders.flatMap((folder) => {
      const names = fs.existsSync(folder) ? fs.readdirSync(folder) : [];
      return names.filter((name) => (PICTURE.exec(name) || [])[1] === id)
        .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
        .map((name) => path.join(folder, name));
    });
    return { text: [...new Set(texts.filter(shown))].join(' '), pictures };
  }

  // storePictures copies the pictures of taken, a map of a criterion to its paths, to FOLDER
  // below root in place of those of an earlier matrix, and returns a map of a criterion to the
  // names of its copies. A version of screenshot has at most SCREENSHOT_MOST_FILES files and
  // SCREENSHOT_MOST_BYTES in all, so each criterion gets its first picture before any gets its
  // second, and a picture past a limit is left out.
  function storePictures(root, taken) {
    const folder = path.join(root, FOLDER);
    fs.rmSync(folder, { recursive: true, force: true });
    const kept = new Map();
    const most = Math.max(0, ...[...taken.values()].map((list) => list.length));
    let count = 0;
    let bytes = 0;
    for (let at = 0; at < most; at += 1) {
      for (const [id, list] of taken) {
        const data = count < SCREENSHOT_MOST_FILES && list[at]
          ? regular(list[at], SCREENSHOT_MOST_BYTES - bytes) : null;
        if (!data || !data.subarray(0, PNG.length).equals(PNG)) continue;
        const names = kept.get(id) || [];
        names.push(`${id}-${names.length + 1}.png`);
        kept.set(id, names);
        fs.mkdirSync(folder, { recursive: true });
        fs.writeFileSync(path.join(folder, names[names.length - 1]), data);
        count += 1;
        bytes += data.length;
      }
    }
    return kept;
  }

  // newestOf returns the entry of index.json of the newest version of type and name that counts,
  // or null for none.
  function newestOf(context, type, name) {
    const number = context.counted(type, name);
    return context.counts(type, name).find((one) => one.number === number) || null;
  }

  // pushedBy returns the newest version of the screenshot CHECKS that counts, when a session of
  // verify-implementation in the run with the id run pushed it, else null.
  function pushedBy(context, run) {
    const version = newestOf(context, 'screenshot', CHECKS);
    return version && run && isObject(version.writer) && version.writer.run_id === run &&
      version.writer.workflow === 'verify-implementation' ? version : null;
  }

  // picturesShow reports whether proof, that of a row of the criterion id, is pictures of id in
  // the newest version of the screenshot CHECKS that counts, which this run of Verify pushed.
  // The names are the same in each run, so a version of another run has pictures of another
  // commit. With no inputs.json, the run is unknown, and no picture counts.
  function picturesShow(context, id, proof) {
    const { qory } = context.inputs
      ? readQory(context.workingFolder || process.cwd(), context.inputs, context.env) : {};
    const version = isObject(qory) ? pushedBy(context, qory.run_id) : null;
    return version !== null && proof.every((one) => one.type === 'screenshot' &&
      (PICTURE.exec(one.file) || [])[1] === id &&
      version.files.some((file) => file.filename === one.file));
  }

  // pictureFiles returns { name, file } of each picture that the newest verification can name as
  // proof, by criterion and number: the criterion, and the absolute path in the pulled folder.
  // It has those of the run that pushed that verification, when it is of commit, as
  // picturesShow judged them in the push.
  function pictureFiles(context, commit) {
    const newest = newestOf(context, 'verification', 'main');
    const run = newest && isObject(newest.writer) ? newest.writer.run_id : null;
    const version = pushedBy(context, run);
    if (!version) return [];
    const { text } = lib.newestNamed(context, 'verification', 'main', 'verification.json');
    if (lib.parseJson(text, 'verification').target_version !== commit) return [];
    return version.files.map((file) => file.filename).filter((name) => PICTURE.test(name))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .map((name) => ({ name: PICTURE.exec(name)[1], file: path.resolve(context.store,
        'screenshot', CHECKS, `v${version.number}`, name) }));
  }

  return { measured, pictureFiles, picturesShow, storePictures };
};

module.exports.PICTURE = PICTURE;
