// The rule that a green check runs once per state. In a session of a workflow of BUILDS, whose
// run works in one checkout, run does not run a check again when the newest record of the same
// state is green. The state is what key reads of the record: the run, the checkout, the commit,
// the command, the paths, the build plan version, and for run locked the lock version. A record
// of run locked counts for the criteria that it has. No tracked or untracked file may be changed
// before or after the check. An install, a fetch or a change command that ran after the record
// ends the rule, since each can change files that git ignores. The runner installs before it
// compares, so a session in a new container that installs or fetches runs each check once. A
// record that cannot be read ends the rule too.
// shortcut: a session can edit a record of .reports/runs/, as checksRunning of verbs/run.cjs
// says of the ledger, and a change of an ignored file shows in no record; Verify runs each
// locked check in its own containers. Replace it when qory keeps the records.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { isMap } = require('./repository-settings.cjs');

const BUILDS = ['implement-plan', 'implement-fast-track'];
// The verbs of the records that end the rule for each check before them.
const CHANGES = ['install', 'fetch', 'command'];

module.exports = (lib) => {
  const { cut } = lib;
  const starts = require('./start.cjs')(lib);
  const { lineOf } = require('./records.cjs')(lib);

  // inBuild reports whether the rule applies to the session of io for verb: qory.start_commits
  // of the inputs.json in the harness home lists each checkout of the run, and a record has the
  // state of one, so a further repository or the folder of a change request ends the rule.
  function inBuild(io, verb) {
    const qory = starts.homeQory(io, verb);
    return Boolean(qory) && isMap(qory.workflow) && BUILDS.includes(qory.workflow.name) &&
      Array.isArray(qory.start_commits) && qory.start_commits.length === 1;
  }

  // key returns the state of one, a record of run, as a text. No other verb writes top.
  const key = (one) => JSON.stringify([one.kind, one.second_run, one.run_id, one.top,
    one.commit, one.clean, one.build_plan, one.paths, one.command,
    one.groups && one.groups.map((group) => group.command), one.lock]);

  // greenLines returns the lines to print in place of the check that would write the record
  // base, or null when the check must run: the line of the newest record of the state of base in
  // the artifact folder root, when that record is green with no reason, then the last line. asked
  // has the criteria of the checks of run locked, else none: a record with none of them does not
  // count, and a green record with only some of them does not either.
  function greenLines(root, base, asked) {
    const folder = path.join(root, '.reports', 'runs');
    try {
      const names = fs.readdirSync(folder).filter((name) => name.endsWith('.json')).sort();
      for (const name of names.reverse()) {
        const one = JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
        if (CHANGES.includes(one.verb)) return null;
        if (key(one) !== key(base)) continue;
        const has = asked.filter((id) => one.checks.some((check) => check.criterion === id));
        if (asked.length && !has.length) continue;
        if (one.state !== 'green' || one.reasons.length || one.clean_after !== true) return null;
        if (has.length < asked.length) continue;
        const what = [base.kind, ...(base.criteria || [])].join(' ');
        return [lineOf(path.basename(name, '.json')), `Did not run ${cut(what, 60)} again on ` +
          `${one.commit.slice(0, 12)}: it was green at ${one.at.slice(11, 16)}, and no file ` +
          'changed since.'];
      }
    } catch {
      return null;
    }
    return null;
  }

  return { inBuild, greenLines };
};
