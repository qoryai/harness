// The tables of build-report.md of the standard track, rendered from records, so that no
// agent types a result: the verb report-build writes them, and the check of the type
// build-report renders them again and compares the text byte for byte. The records are the
// build ledger, .reports/build-ledger.json of the artifact folder, the check records of
// .reports/runs/, the newest acceptance lock, which records that each check failed on the
// start commit, open-findings.json beside the inputs.json of the session, with the open
// findings of every stage, the newest feedback and questions, for the replies to the points of
// feedback, and the previous version of build-report.md for the rounds before the latest.
//
// shortcut: no verb records the full suite, so the full-suite line is `unknown`; replace it
// when a verb writes it.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const git = require('./git.cjs');
const { SCHEMAS } = require('./template.cjs');

const FILE = 'build-report.md';
// The last line of ## Review rounds.
const CLOSING = 'The result of the last round is in the review in Qory Apiary, not in this report.';
// The text of an item of ## Left out that the check of the report refuses.
const REPLACED = "an item that the report cannot contain; see the row's report in the ledger";
// The item of ## Left out for a row with a list `Left out:` that leftOut cannot read.
const UNREAD =
  "a list Left out: that the report cannot read; see the row's report in the ledger";
// The text of a line of ## Replies that the check of the report rejects.
const REPLY_REPLACED = "a reply that the report cannot contain; see the row's reply in the ledger";
// The most characters of the text of a line of ## Replies.
const REPLY_TEXT = 500;

module.exports = (lib) => {
  const {
    FINDINGS_BYTES, FINDINGS_FIX, Missing, POINT_TEXT, cells, cut, isObject, lines, parseJson,
    plainText, readFile, readLimited, readOpen, schema, sections,
  } = lib;
  const LEDGER = schema.load(SCHEMAS, 'build-ledger');

  // esc returns text as the content of a table cell: a | is \|, and each backslash
  // before it is doubled, so that the backslash in the text is not an escape.
  const esc = (text) => String(text).replace(/(\\*)\|/g, '$1$1\\|');

  // table returns the lines of a table with the header head and one row for each of rows.
  const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`,
    ...rows.map((row) => `| ${row.map(esc).join(' | ')} |`)];

  // readLedger returns the build ledger of the artifact folder root, or null when the
  // folder has none.
  function readLedger(root) {
    const file = path.join(root, '.reports', 'build-ledger.json');
    if (!fs.existsSync(file)) return null;
    const data = parseJson(readFile(file, '.reports/build-ledger.json'),
      '.reports/build-ledger.json', 'steps');
    const found = schema.errors(LEDGER, data, 'build-ledger.json');
    if (found.length) {
      throw new Missing('Run checks.cjs resume again.\n.reports/build-ledger.json breaks its ' +
        `schema: ${found[0].split('\n')[0]}`);
    }
    return data;
  }

  // readRecords returns the check records of .reports/runs/ of root, oldest first.
  function readRecords(root) {
    const folder = path.join(root, '.reports', 'runs');
    let names;
    try {
      names = fs.readdirSync(folder);
    } catch {
      return [];
    }
    return names.filter((name) => name.endsWith('.json')).sort().flatMap((name) => {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
        return isObject(data) ? [data] : [];
      } catch {
        return [];
      }
    });
  }

  // readRound returns the open findings of every stage that the session started with, from
  // the open-findings.json beside the inputs.json inputs, { round, reviewers, findings }, or
  // null when inputs or the file is missing. reviewers are the reviewers of those findings.
  // kinds is the map of the finding kinds of the registry.
  function readRound(inputs, kinds) {
    if (!inputs) return null;
    const file = path.join(path.dirname(inputs), 'open-findings.json');
    let stat;
    try {
      stat = fs.lstatSync(file);
    } catch {
      return null;
    }
    if (!stat.isFile()) {
      throw new Missing('Give report-build the open-findings.json that qory wrote.\n' +
        'It is not a regular file.');
    }
    if (stat.size > FINDINGS_BYTES) {
      throw new Missing(`${FINDINGS_FIX}\n"open-findings.json" has ${stat.size} bytes.`);
    }
    const data = parseJson(readLimited(file, 'open-findings.json', stat.size, FINDINGS_BYTES),
      'open-findings.json');
    const { round, findings } = readOpen(data, 'open-findings.json', kinds);
    const open = findings.filter((one) => one.state === 'open');
    return {
      round, findings: open,
      reviewers: [...new Set(open.filter((one) => one.source.kind === 'reviewer')
        .map((one) => one.source.name))],
    };
  }

  // roundText returns the lines of ### Round <N> of round, as readRound returns it.
  function roundText(round) {
    const out = [`### Round ${round.round}`, ''];
    if (round.reviewers.length) out.push(`Reviewers: ${round.reviewers.join(', ')}.`, '');
    if (!round.findings.length) {
      out.push('None.');
    } else {
      out.push(...table(['Finding', 'Source', 'Blocking', 'Proof'], round.findings.map((one) =>
        [`${one.id}: ${one.point}`, one.from,
          one.severity === 'blocking' ? 'yes' : 'no',
          one.proof === null || one.proof === '' ? 'none' : cut(one.proof, POINT_TEXT)])));
    }
    return out.join('\n');
  }

  // earlierRounds returns each round of ## Review rounds of the text previous, a version
  // of the report, as { number, text }, with the text as it is in that version.
  function earlierRounds(previous) {
    const part = previous === null ? null
      : sections(lines(previous), 2).find((one) => one.title === 'Review rounds');
    if (!part) return [];
    const out = [];
    for (const line of part.lines) {
      const match = !line.fenced && /^### Round ([1-9][0-9]*)\s*$/.exec(line.text);
      if (match) out.push({ number: Number(match[1]), body: [line.text] });
      else if (out.length) out[out.length - 1].body.push(line.text);
    }
    return out.map(({ number, body }) => {
      const keep = [...body];
      const trim = () => { while (keep.length && keep[keep.length - 1].trim() === '') keep.pop(); };
      trim();
      if (keep[keep.length - 1] === CLOSING) keep.pop();
      trim();
      return { number, text: keep.join('\n') };
    });
  }

  // blockingRound reports whether the text of a round has a row with yes in Blocking.
  const blockingRound = (text) => text.split('\n').filter((line) => /^\|/.test(line)).slice(2)
    .some((line) => cells(line)[2] === 'yes');

  // leftOut reads each list `Left out:` of report as { items, problems }: the lines `- <item>:
  // <risk>` or `* <item>: <risk>` after the header, blank lines skipped, up to the next
  // heading or the end. A list that it cannot read adds a problem, the cause in words. A
  // line that reads as a header in another spelling is a problem, not an absent list.
  function leftOut(report) {
    const rows = report.replace(/\r\n?/g, '\n').split('\n');
    const items = [];
    const problems = [];
    const bullet = /^[-*] /;
    rows.forEach((row, at) => {
      const head = /^(?:\*\*)?Left out:(?:\*\*)?[ \t]*(.*)$/.exec(row.trimEnd());
      if (!head) {
        const bare = row.replace(/^[#*\s]+|[#*\s]+$/g, '');
        if (/^left out\**:?\**(?:\s*none\.?)?$/i.test(bare) || /^left out\**\s*:/i.test(bare)) {
          problems.push('a header that is not `Left out:` or `**Left out:**` at column 0');
        }
        return;
      }
      const none = /^(?:\*\*)?none\.?$/i.test(head[1]);
      if (head[1] && !none) {
        problems.push('text after `Left out:` on its line that is not none');
        return;
      }
      let next = at + 1;
      while (next < rows.length && rows[next].trim() === '') next += 1;
      if (/^\s+[-*] /.test(rows[next] || '')) {
        problems.push('an indented list');
        return;
      }
      const found = [];
      let flaw = '';
      for (; next < rows.length && !rows[next].startsWith('#'); next += 1) {
        if (rows[next].trim() === '') continue;
        if (bullet.test(rows[next])) found.push(rows[next].slice(2).trim());
        else {
          if (found.length) {
            flaw = /^\s/.test(rows[next]) ? 'an item that continues on an indented line'
              : 'a line that is not an item in the list `Left out:`';
          }
          break;
        }
      }
      if (none && found.length) problems.push('items after `Left out: none`');
      else if (flaw && !none) problems.push(flaw);
      else if (!none && !found.length) problems.push('no item and no none after `Left out:`');
      else items.push(...found);
    });
    return { items, problems };
  }

  // stateAt returns the result, green or red, of the locked check on commit in the newest
  // record of `run locked` on that commit with no uncommitted change, or unknown.
  function stateAt(records, commit, check) {
    let found = 'unknown';
    for (const record of records) {
      if (record.verb !== 'run' || record.kind !== 'locked' || record.commit !== commit ||
        record.clean !== true || !Array.isArray(record.checks)) continue;
      const one = record.checks.find((entry) => isObject(entry) &&
        entry.criterion === check.criterion && entry.path === check.path);
      if (one && ['green', 'red'].includes(one.state)) found = one.state;
    }
    return found;
  }

  // gather returns what render needs, or null when the artifact folder has no build
  // ledger. context is the Context of the artifact folder, cwd the working folder, env the
  // environment for git, inputs the path of the inputs.json of the session, or null, and kinds
  // the map of the finding kinds of the registry.
  function gather({ context, cwd, env, inputs, kinds }) {
    const ledger = readLedger(context.root);
    if (!ledger) return null;
    const head = git.head(cwd, env);
    if (!head) {
      throw new Missing('Run the verb in the checkout of the work.\ngit has no HEAD there.');
    }
    const lock = context.newest('acceptance-lock', 'acceptance-lock.json');
    const locked = lock ? parseJson(lock.text, `acceptance-lock version ${lock.number}`) : null;
    const previous = context.history('build-report', FILE);
    return {
      ledger, head, records: readRecords(context.root),
      checks: locked && Array.isArray(locked.checks) ? locked.checks.filter(isObject) : [],
      round: readRound(inputs, kinds), previous: previous ? previous.text : null,
      machine: context.machine, points: pointRows(context, ledger.steps),
    };
  }

  // The word of a criterion change that ended, by its output.
  const CHANGED = { 'acceptance-criteria': 'criterion changed',
    'demo-scenarios': 'scenario changed' };

  // pointRows returns the rows of ## Replies for the points of the newest feedback, in its
  // order, each { id, word, text }, with the id `p1, "<words>"`. A fix is fixed, with the reply
  // of its newest done row fix:<id>, else not built. A criterion change is criterion changed
  // or scenario changed when it ended, as changeEnded of lib/amended.cjs reads it, else not
  // changed. A question is answered when the newest questions have its question answered or
  // decided, else not answered. Each row but fixed has the reply that the reply writer wrote
  // for the point, else its change.
  function pointRows(context, steps) {
    const data = lib.storedFeedback(context);
    if (!data.points.length) return [];
    const newest = context.newest('questions', 'questions.json');
    const questions = newest ? parseJson(newest.text, `questions version ${newest.number}`,
      'questions').questions.filter(isObject) : [];
    return data.points.filter(isObject).map((point) => {
      const id = `${point.id}, "${lib.wordsOf(String(point.quote || ''))}"`;
      const text = [point.reply, point.change].find((one) => typeof one === 'string' && one) ||
        '';
      if (point.sort === 'fix') {
        const done = steps.filter((row) => row.id === `fix:${point.id}` && row.state === 'done' &&
          row.reply).at(-1);
        return done ? { id, word: 'fixed', text: done.reply.reason }
          : { id, word: 'not built', text };
      }
      if (point.sort === 'criterion-change') {
        const ended = lib.changeEnded(context, point) && CHANGED[point.output];
        return { id, word: ended || 'not changed', text };
      }
      const question = questions.find((one) => one.id === point.question);
      const answered = Boolean(question) && ['answered', 'decided'].includes(question.state);
      return { id, word: answered ? 'answered' : 'not answered', text };
    });
  }

  // refused reports whether the check of the type build-report refuses text, a line of
  // ## Left out: it runs markdownText on it, with machine as the pattern of context.machine.
  function refused(text, machine) {
    let count = 0;
    const probe = { context: { machine }, did() {}, find() { count += 1; } };
    lib.markdownText(probe, FILE, text);
    return count > 0;
  }

  // repliesText returns the lines of ## Replies, one per row { id, word, text }, in the order
  // of rows: `- <id>, <word>: <text>`, the text cut at 500 characters and replaced when the
  // check of the report rejects it, or "None." with no row.
  function repliesText(rows, machine) {
    if (!rows.length) return ['None.'];
    return rows.map(({ id, word, text }) => {
      const line = `- ${id}, ${word}: ${cut(plainText(text), REPLY_TEXT)}`;
      return refused(line, machine) ? `- ${id}, ${word}: ${REPLY_REPLACED}` : line;
    });
  }

  // leftLines returns the lines of ## Left out of the ledger rows, or none of them. An item that
  // the check of the report fails, such as a path of the machine or a link that is not
  // https://, is replaced. A list that leftOut cannot read adds one line and the report goes
  // on: a done row never changes, so a stop would loop.
  function leftLines(rows, machine) {
    return rows.flatMap((row) => {
      const read = leftOut(row.report || '');
      return [...read.items
        .map((item) => cut(plainText(item), POINT_TEXT)).filter(Boolean)
        .map((item) => `- ${row.id}: ${item}`)
        .map((line) => (refused(line, machine) ? `- ${row.id}: ${REPLACED}` : line)),
      ...(read.problems.length ? [`- ${row.id}: ${UNREAD}`] : [])];
    });
  }

  // render returns the text of build-report.md of the standard track for what gather
  // returned.
  function render(data) {
    const { ledger, head, records, checks, round } = data;
    const earlier = earlierRounds(data.previous)
      .filter((one) => !round || one.number < round.round).sort((a, b) => a.number - b.number);
    const rounds = earlier.map((one) => ({ ...one, blocking: blockingRound(one.text) }));
    if (round) {
      rounds.push({ number: round.round, text: roundText(round),
        blocking: round.findings.some((one) => one.severity === 'blocking') });
    }
    const count = rounds.reduce((most, one) => Math.max(most, one.number), 0);
    const rows = ledger.steps;
    const out = [];
    out.push(['Summary', [`Commit: ${head}. Review rounds: ${count}. Ready for review.`]]);
    // Role, Tier and Model have one value per agent start of the row, in the order of the
    // starts, or none. A model that fails the check of the report, such as a link that is
    // not https://, is unknown: a done row never changes, so the check would fail each run.
    const each = (row, value) => (row.attempts.length
      ? row.attempts.map(value).join(', ') : 'none');
    const model = (one) => (refused(one.model, data.machine) ? 'unknown' : one.model);
    out.push(['Steps', rows.length
      ? table(['Step', 'Pass', 'Kind', 'State', 'Commit', 'Role', 'Tier', 'Model'],
        rows.map((row) => [row.id, row.pass, row.kind, row.state, row.commit || 'none',
          each(row, (one) => one.role), each(row, (one) => one.tier), each(row, model)]))
      : ['None.']]);
    out.push(['Review rounds', [
      ...(rounds.length ? rounds.flatMap((one) => [one.text, '']) : ['None.', '']), CLOSING]]);
    // A done row of a fix of a finding has the builder's reply, which qory posts. The points of
    // feedback follow, each with the word of its end.
    out.push(['Replies', repliesText([...rows.filter((row) => row.state === 'done' && row.reply &&
      /^fix:f/.test(row.id)).map((row) => ({ id: row.id.replace(/^fix:/, ''),
      word: row.reply.kind, text: row.reply.reason })), ...(data.points || [])],
    data.machine)]);
    out.push(['Checks', [
      ...(checks.length ? [...table(['Check', 'Start', 'Head'], checks.map((check) => [
        `${check.criterion}: ${check.path}`, check.failed_with > 0 ? 'red' : 'unknown',
        stateAt(records, head, check)])), ''] : ['None.', '']),
      'Full suite: unknown.']]);
    out.push(['Counts', table(['Count', 'Value'], [
      ['Replayed steps', rows.reduce((sum, row) => sum + row.replays, 0)],
      ['Review rounds', count], ['Returns', rounds.filter((one) => one.blocking).length]])]);
    const open = rows.filter((row) => row.state !== 'done');
    out.push(['Not run', open.length
      ? open.map((row) => `- ${row.id}, pass ${row.pass}: ${row.state}`) : ['None.']]);
    const left = leftLines(rows, data.machine);
    out.push(['Left out', left.length ? left : ['none']]);
    return `${out.map(([title, body]) => `## ${title}\n\n${body.join('\n')}`).join('\n\n')}\n`;
  }

  // renderFast returns the text of build-report.md of the fast track for what gather returned
  // and the kind words of the change, as `a document`: an opening, then ## Checks that the
  // change is <kind>, ## Not run and ## Left out. The caller has proved the kind, so each check
  // passed. Its short commit id has 12 characters, as the lines of the proof print it.
  //
  // The title has "Fast track", the name of the track fast-track in process.yaml.
  // shortcut: the opening has no line with the link to the draft. The link comes back only when
  // the delivery changes: qory sends the draft after the gate, so the session cannot know it.
  function renderFast(data, kind) {
    const left = leftLines(data.ledger.steps, data.machine);
    return [
      '# Build report: Fast track', '',
      `The change is ${kind}, made on commit ${data.head.slice(0, 12)}.`, '',
      `## Checks that the change is ${kind}`, '',
      ...table(['Check', 'Result'], [[`The change is ${kind}`, 'passed'],
        ['No changed file is in a sensitive area', 'passed']]), '',
      '## Not run', '',
      `- Shape: a member picked the Fast track in Explore, for a change that is ${kind}.`,
      '- The build plan and the acceptance checks: the checks of the kind replace them.',
      "- Verify's run: a member approves the change from the draft.", '',
      '## Left out', '',
      ...(left.length ? left : ['none']), ''].join('\n');
  }

  // split returns each section of the text of a report by its title, as the raw text from
  // its ## line up to the next, line breaks and spaces as they are: a map from the title to
  // that text.
  function split(text) {
    const starts = [0];
    for (const end of text.matchAll(/\r\n?|\n/g)) starts.push(end.index + end[0].length);
    const out = new Map();
    let at = 0;
    for (const part of sections(lines(text), 2)) {
      const first = at;
      at += part.lines.length + (part.title === null ? 0 : 1);
      if (part.title !== null) out.set(part.title, text.slice(starts[first], starts[at]));
    }
    return out;
  }

  return { BUILD_REPORT_FILE: FILE, gatherReport: gather, leftOut, readLedger, readRecords,
    renderFast, renderReport: render, repliesText, splitReport: split };
};
