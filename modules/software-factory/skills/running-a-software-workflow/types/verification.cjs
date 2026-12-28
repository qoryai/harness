// The check of the type verification: verification.json, against
// schemas/verification.schema.json, the verification format of qory's contract, and the rules
// that the schema cannot state: target_version is a full commit id, criteria_version is
// present and is the version of the acceptance criteria that the lock that qory ran locks,
// each live criterion of that version is in matrix once (criteriaVersion of lib/build.cjs),
// and, in a check, no state is above the record that the verb matrix wrote, each evidence and
// proof is the record's, each failed scenario of that record is in failed_scenarios, and
// sensitive_areas is the record's, so that no area or file is left out or added. A criterion
// has the state person exactly when its check is Person. In a push, a met criterion with a demo
// check needs demo evidence that shows it met, with that proof, and a criterion with the check
// Person the proof and evidence that matrix computes from the demo evidence; a row whose proof
// is the pictures of the changed pages of the fast track, the proof that byPages computes. The
// proof of a criterion with the check Tests is pictures that its checks took, in the newest
// version of the screenshot checks (picturesShow of lib/measured.cjs). For a work item with no
// acceptance criteria (criterialess of lib/build.cjs), no criteria are read, and only the
// record of matrix --no-criteria is compared.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

const { PAGE_PICTURE } = require('../lib/page-names.cjs');

module.exports = (lib) => {
  const { COMMIT, MATRIX_RECORD, byDemo, byPages, characters, criteriaVersion, criterialess,
    fastBuilt, forPerson, isObject, jsonFile, paths, personPages, short } = lib;

  const { picturesShow } = require('../lib/measured.cjs')(lib);
  const FILE = 'verification.json';

  // A state, from the highest: the record of matrix is the ceiling of the file. person has no
  // rank: the state of a criterion with the check Person is person, and no other is.
  const RANK = { met: 2, not_met: 1 };

  // criteriaOnce checks that each live criterion is in matrix exactly once, and that each
  // criterion there is live.
  function criteriaOnce(run, matrix, live) {
    run.did('criteria');
    const ids = live.map((criterion) => criterion.id);
    const counts = new Map();
    for (const row of matrix) {
      if (!ids.includes(row.criterion)) {
        run.find(`Remove ${row.criterion} from matrix of ${FILE}.\nThe acceptance criteria ` +
          'have no such criterion that is not removed.');
        continue;
      }
      counts.set(row.criterion, (counts.get(row.criterion) || 0) + 1);
    }
    for (const id of ids) {
      const count = counts.get(id) || 0;
      if (count === 0) run.find(`Add ${id} to matrix of ${FILE}.\nIt is not there.`);
      else if (count > 1) {
        run.find(`Keep ${id} once in matrix of ${FILE}.\nIt is there ${count} times.`);
      }
    }
  }

  // sameProof reports whether the proof of row, a row of the file, is proof, a list of { type,
  // file } or undefined for none.
  const sameProof = (row, proof) => isDeepStrictEqual(row.proof || [], proof || []);

  // sameStandIns reports whether row, of a matrix, has the systems of standIns, a list or
  // undefined for none.
  const sameStandIns = (row, standIns) => isDeepStrictEqual(row.stand_ins || [], standIns || []);

  // aboveRecord finds a state of the file above the record that the verb matrix wrote, in a
  // check, and a record that is missing or that matrix did not write: a verification typed by
  // hand has no record. A criterion that the record lacks, an evidence, a proof or stand_ins
  // other than the record's, a failed scenario of the record that the file lacks, and
  // sensitive_areas other than the record's are findings too. form is the arguments of the
  // matrix that writes the record.
  // shortcut: the push reads no record and has no checkout to compute sensitive_areas again; the
  // guard stops an edit after step 8. Replace if qory's push check gets the checkout.
  function aboveRecord(run, data, form = '--version <N>') {
    if (run.context.mode !== 'check') return;
    run.did('matrix record');
    const file = path.join(run.context.root, MATRIX_RECORD);
    let record = null;
    let cause = `${MATRIX_RECORD} does not exist.`;
    if (fs.existsSync(file)) {
      cause = `${MATRIX_RECORD} is not a record that matrix writes.`;
      try {
        record = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {
        record = null;
      }
    }
    if (!isObject(record) || typeof record.commit !== 'string' || !Array.isArray(record.matrix)) {
      run.find(`Run matrix ${form} to write ${MATRIX_RECORD}.\n${cause} A state in ` +
        `${FILE} needs the record of matrix.`);
      return;
    }
    if (record.commit !== data.target_version) {
      run.find(`Run matrix again, or set target_version of ${FILE} to the commit of its record.` +
        `\nThe record of matrix is of ${short(record.commit, 40)}.`);
      return;
    }
    const failed = new Set(data.failed_scenarios.map((one) => one.scenario));
    for (const scenario of Array.isArray(record.failed_scenarios) ? record.failed_scenarios : []) {
      if (failed.has(scenario)) continue;
      run.find(`Put ${short(scenario, 20)} back in failed_scenarios of ${FILE}, or run matrix ` +
        `again.\nThe record of matrix has ${short(scenario, 20)} as a failed scenario.`);
    }
    if (!isDeepStrictEqual(data.sensitive_areas || [], record.sensitive_areas || [])) {
      run.find(`Set sensitive_areas of ${FILE} to the record's, or run matrix again.\nThe ` +
        'record of matrix has other sensitive areas or files.');
    }
    const rows = new Map(record.matrix.filter(isObject).map((row) => [row.criterion, row]));
    for (const row of data.matrix) {
      const got = rows.get(row.criterion);
      if (!got) {
        run.find(`Run matrix again.\nThe record of matrix has no result for ${row.criterion}.`);
      } else if (RANK[row.state] > RANK[got.state] ||
        (row.state !== got.state && [row.state, got.state].includes('person'))) {
        run.find(`Set the state of ${row.criterion} in ${FILE} to ${got.state}, or run matrix ` +
          `again.\nThe record of matrix has ${row.criterion} as ${got.state}.`);
      } else if (row.evidence !== got.evidence) {
        run.find(`Set the evidence of ${row.criterion} in ${FILE} to the record's, or run ` +
          `matrix again.\nThe record of matrix has other evidence for ${row.criterion}.`);
      } else if (!sameProof(row, got.proof)) {
        run.find(`Set the proof of ${row.criterion} in ${FILE} to the record's, or run matrix ` +
          `again.\nThe record of matrix has other proof for ${row.criterion}.`);
      } else if (!sameStandIns(row, got.stand_ins)) {
        run.find(`Set the stand_ins of ${row.criterion} in ${FILE} to the record's, or run ` +
          `matrix again.\nThe record of matrix has other stand_ins for ${row.criterion}.`);
      }
    }
  }

  // demoRows finds, in a push, each met row of a criterion of live with the check `Demo: <title>`
  // whose demo evidence in the push store does not show it met on target_version with the row's
  // proof and stand_ins, as byDemo of lib/demo-evidence.cjs judges it for matrix; stand_ins on any
  // other row; a not met row of such a criterion with a proof that its demo does not have; a row
  // of a criterion with the check Person with other proof or evidence than forPerson returns; and
  // proof on a row of a criterion of live with the check Tests that is no picture of its checks,
  // as picturesShow reads it. The record of matrix is in the session, so the push judges the
  // evidence again. It runs whatever criteria_version is: a row of a criterion that live lacks is
  // not judged here. A target_version that is no commit id is a finding already, so it judges
  // nothing then.
  function demoRows(run, data, live) {
    if (run.context.mode !== 'push' || !COMMIT.test(data.target_version)) return;
    run.did('demo evidence');
    // judge returns the state of the Demo criterion of row, by the pictures of the pages when
    // its proof has one, else by its demo; the push store has the build ledger.
    // The pictures of the pages are proof only on the fast track, as matrix takes them.
    const fast = fastBuilt(run.context);
    const pages = (row) => fast && (row.proof || []).some((one) => isObject(one) &&
      PAGE_PICTURE.test(one.file));
    const judge = (row, demo) => (pages(row)
      ? byPages(run.context, run.context, data.target_version)
      : byDemo(run.context, row.criterion, demo[1].trim(), data.target_version));
    const demos = new Map(live.map((one) => [one.id, /^Demo: (.+)$/.exec(one.check || '')]));
    const wrong = (row) => `Run matrix again.\nThe proof of ${row.criterion} in ${FILE} is not ` +
      'the film or picture of its demo.';
    const replaced = (row) => `Run matrix again.\nThe stand_ins of ${row.criterion} in ` +
      `${FILE} are not those of its demo.`;
    const people = new Set(live.filter((one) => one.check === 'Person').map((one) => one.id));
    for (const row of data.matrix) {
      const demo = demos.get(row.criterion);
      if (demos.has(row.criterion) && row.stand_ins && !(demo && row.state === 'met')) {
        run.find(replaced(row));
        continue;
      }
      if (people.has(row.criterion)) {
        if (row.state !== 'person') continue;
        // On the fast track, the pictures of the pages are the proof whenever Build took them.
        const shown = personPages(run.context, run.context, data.target_version);
        const got = pages(row) || (fast && shown.proof) ? shown
          : forPerson(run.context, row.criterion, data.target_version);
        if (row.evidence !== got.text || !sameProof(row, got.proof)) {
          run.find(`Run matrix again.\nThe proof of ${row.criterion} in ${FILE} is not the ` +
            'film or pictures of the scenarios that show it.');
        }
        continue;
      }
      if (!demo) {
        if (demos.has(row.criterion) && row.proof &&
          !picturesShow(run.context, row.criterion, row.proof)) {
          run.find(`Remove the proof of ${row.criterion} from ${FILE}, or run matrix again.\n` +
            'Its criterion has no demo check, and the proof is no picture of its checks in the ' +
            'newest screenshot checks of this run.');
        }
        continue;
      }
      if (row.state === 'not_met' && row.proof) {
        const got = judge(row, demo);
        if (got.state !== 'not_met' || !sameProof(row, got.proof)) run.find(wrong(row));
        continue;
      }
      if (row.state !== 'met') continue;
      const got = judge(row, demo);
      if (got.state === 'met') {
        if (!sameProof(row, got.proof)) run.find(wrong(row));
        else if (!sameStandIns(row, got.standIns)) run.find(replaced(row));
      } else {
        run.find(got.state === 'not_met'
          ? `Run matrix again, or set ${row.criterion} to not_met in ${FILE} with the line ` +
            `below as its evidence.\n${got.text}`
          : `Run matrix again.\n${got.reason}`);
      }
    }
  }

  // persons finds each row of matrix whose state is person and whose criterion's check in live
  // is not Person, and each row of a criterion with the check Person whose state is another:
  // a member judges that criterion, and only that one.
  function persons(run, matrix, live) {
    const people = new Set(live.filter((one) => one.check === 'Person').map((one) => one.id));
    for (const row of matrix) {
      if (people.has(row.criterion) && row.state !== 'person') {
        run.find(`Set the state of ${row.criterion} in ${FILE} to person, or run matrix ` +
          'again.\nIts check is Person, so a member judges it.');
      } else if (!people.has(row.criterion) && row.state === 'person') {
        run.find(`Set the state of ${row.criterion} in ${FILE} to met or not_met, or run matrix ` +
          'again.\nOnly a criterion with the check Person has the state person.');
      }
    }
  }

  // verification reads the criteria first: a finding of that read is the one finding, so that
  // the line for a member comes before any finding of the format.
  function verification(run, files) {
    const { context } = run;
    const described = criterialess(context);
    const judged = described ? null : criteriaVersion(run, 'the verification',
      { plugin: context.plugin, env: context.env || process.env }, 'check verification');
    if (!described && !judged) return;
    const data = jsonFile(run, 'verification', FILE, files.get(FILE));
    if (!data) return;
    // The contract's grammar of target_version fits a version of any target; the target of a
    // software factory is a repository, whose version is a commit.
    run.did('commit');
    if (!COMMIT.test(data.target_version)) {
      run.find(`Set target_version of ${FILE} to the verified commit's full id.\nIt is ` +
        `${short(data.target_version, 80)}, and a full id is 40 or 64 lower-case hexadecimal ` +
        'digits.');
    }
    if (described) {
      persons(run, data.matrix, []);
      aboveRecord(run, data, '--no-criteria');
      return;
    }
    const { live } = judged;
    // The schema, qory's file byte for byte, has criteria_version optional for a work item
    // with no acceptance criteria; a work item with criteria needs it.
    if (data.criteria_version === undefined) {
      run.find(`Set criteria_version of ${FILE} to ${judged.number}, or run matrix again.\n` +
        'The work item has acceptance criteria.');
      return;
    }
    // criteria_version is the version that the rows are judged against, the one that the lock
    // that qory ran locks, which qory compares, or without a snapshot the version of
    // criteriaText.
    // shortcut: a push and end --offline read no launch snapshot, as their containers have
    // none. They compare no criteria_version, and check the criteria of the rows only when
    // criteria_version is the version that their store has; the check in the session compared
    // both. Replace it when qory mounts the snapshot there.
    const snapshotless = context.mode === 'push' || context.offline;
    if (!snapshotless) {
      run.did('criteria version');
      if (data.criteria_version !== judged.number) {
        run.find(`Run matrix again, or set criteria_version of ${FILE} to ${judged.number}.\n` +
          `It is ${data.criteria_version}, and the run reads version ${judged.number} of the ` +
          'acceptance criteria.');
      }
    }
    if (!snapshotless || data.criteria_version === judged.number) {
      criteriaOnce(run, data.matrix, live);
    }
    // The state person is judged whatever criteria_version is, as the proof of demoRows is.
    persons(run, data.matrix, live);
    aboveRecord(run, data);
    demoRows(run, data, live);
    data.matrix.forEach((row, place) => {
      if (row.evidence === undefined) return;
      characters(run, FILE, `/matrix/${place}/evidence`, row.evidence);
      paths(run, FILE, `/matrix/${place}/evidence`, row.evidence);
    });
  }

  return {
    type: 'verification',
    main: FILE,
    words: 'verification',
    reviewer: null,
    check: verification,
  };
};
