// The reviews that are due at the end of a session on the computer of a member: each reviewer of
// an output that the session stored and that has not reported in it.
'use strict';

const fs = require('node:fs');

const { isObject, short } = require('./base.cjs');
const { NOT_REVIEWED } = require('./end.cjs');
const { results } = require('./reports.cjs');

// reviewersOf returns the names of the reviewers of def, a type or an entry of reviews of the
// registry, with home the harness home or null: the list reviewer, or what it returns for home
// when it is a function, [] for null.
function reviewersOf(def, home) {
  const { reviewer } = def;
  return (typeof reviewer === 'function' ? reviewer(home) : reviewer) || [];
}

// The key of an output in the notes of end.json.
const keyOf = (one) => `${one.type}/${one.name}`;

// notedOutputs reads the member outputs of .reports/end.json: for each session number, the
// newest version of each output of the run that an end call of that session found, by keyOf. A
// file that cannot be read has none, and an entry that is not a map is left out.
function notedOutputs(file) {
  let data = null;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
  return Object.fromEntries(Object.entries(isObject(data) && isObject(data.outputs)
    ? data.outputs : {}).filter(([, numbers]) => isObject(numbers)));
}

// newestOutputs returns the newest number of each output of versions, by keyOf.
function newestOutputs(versions) {
  const newest = {};
  for (const one of versions) {
    newest[keyOf(one)] = Math.max(newest[keyOf(one)] || 0, one.number);
  }
  return newest;
}

// storedHere returns the versions of versions, those that the run wrote, that session stored,
// without the withdrawals: another workflow stored none of them, and none is one that an end
// call of another session noted in noted.
// shortcut: a version has its workflow and no session, so on a second computer, which has no
// notes, a version of an earlier round of the same workflow counts too; replace it when the
// index has the number of the session.
function storedHere(versions, { workflow, session, noted }) {
  const others = Object.entries(noted).filter(([number]) => number !== String(session))
    .map(([, numbers]) => numbers);
  return versions.filter((one) => !one.withdrawn &&
    (one.workflow === null || one.workflow === workflow) &&
    others.every((numbers) => !(numbers[keyOf(one)] >= one.number)));
}

// dueReviews finds each reviewer that is due and has not reported in session: one that
// reviewers, the agents of the workflow, lists, for an output of stored, what storedHere
// returned. registry lists the reviewers of each output, under types and reviews, home is the
// harness home, and root the artifact folder. Only a report that results.json has with session
// counts. Each result is { line, point, item }, as endList reads it.
function dueReviews(root, { registry, home, reviewers, stored, session }) {
  const reported = new Set(results(root).filter((one) => one.session === session)
    .map((one) => one.agent));
  return [...registry.types, ...registry.reviews].flatMap((def) => {
    const names = stored.filter((one) => one.type === def.type &&
      (!def.when || def.when(root, one.name)));
    if (!names.length) return [];
    return [...new Set(reviewersOf(def, home))]
      .filter((name) => reviewers.includes(name) && !reported.has(name))
      .map((name) => ({
        line: `Start ${short(name)} on the ${def.words}${def.plural ? '' : ' draft'}.\n` +
          `This session recorded no report of ${name}. Its report goes to ` +
          `.reports/${name}-<n>.md, and checks.cjs report records it.`,
        point: NOT_REVIEWED,
        item: [{ type: def.type, words: def.words, plural: def.plural === true }],
        agent: name,
      }));
  });
}

module.exports = { dueReviews, newestOutputs, notedOutputs, reviewersOf, storedHere };
