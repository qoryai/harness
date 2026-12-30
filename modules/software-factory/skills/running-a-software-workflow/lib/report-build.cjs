// The tables of build-report.md of the standard track, rendered from records, so that no
// agent types a result: the verb report-build writes them, and the check of the type
// build-report renders them again and compares the text byte for byte. The records are the
// build ledger, .reports/build-ledger.json of the artifact folder, the check records of
// .reports/runs/, the newest acceptance lock, which records that each check failed on the
// start commit, open-findings.json beside the inputs.json of the session, with the open
// findings of every stage, the newest feedback and questions, for the replies to the points of
// feedback, and the previous version of build-report.md for the rounds before the latest. The
// parts that the steps left out come from their reports in the ledger, and from
// .reports/left-out.md, where the submission writer says of each part whether the work has it
// now.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { PAGE_WIDTHS, PAGES_FILE } = require('./capture.cjs');
const { PAGES_NAME, lacking, listed, pictureFile, plainName } = require('./page-names.cjs');
const git = require('./git.cjs');
const { regular } = require('./runner.cjs');
const { SCHEMAS } = require('./template.cjs');

const FILE = 'build-report.md';
// The last line of ## Review rounds.
const CLOSING = 'The result of the last round is in the review in Qory Apiary, not in this report.';
// The line of ## Checks for a work item with no acceptance criteria (changeDescription of
// lib/build.cjs).
const NO_CRITERIA = 'No acceptance checks: the work item has no acceptance criteria.';
// The line of ## Checks with no locked check.
const NO_CHECKS = 'No acceptance check.';
// The title of the first section of the fast track, which ends with the kind words of the change,
// and the title in its place for a kind whose proof reads only the paths of the changed files.
const CHECKS = 'Checks that the change is ';
const CHANGED_FILES = 'Checks of the changed files';
// The headings of the parts that the steps left out: those that are still not built when Build
// ends, and with no such list, the list of each step as it ended.
const LEFT = 'Left out';
const LEFT_ENDED = 'Left out when each step ended';
// The list of the submission writer, its most bytes, and a line of it: the key of a part, as
// leftItems returns it, and BUILT or the words for a person.
const LEFT_FILE = path.join('.reports', 'left-out.md');
const LEFT_BYTES = 64 * 1024;
const LEFT_LINE = /^- (\S+, pass [0-9]+, item [0-9]+): (.*\S)\s*$/;
const BUILT = /^built\.?$/i;
// The section of the pages that lack a picture, which the report has only with such a page.
const UNSEEN = 'Changed pages with no picture';
// The text of a left-out part that the check of the report refuses also without the words that
// it refuses.
const REPLACED = 'an item that this report cannot show';
// The item for a row with a list `Left out:` that leftOut cannot read.
const UNREAD = 'a list that this report cannot show';
// The line of ## Left out of the fast track for a point that asks for more than the kind of
// the proposal (outsidePoints), with the request in the member's words.
const NOT_BUILT_START = '- Not built: ';
const OUTSIDE_LINE = (request, fast, kind) =>
  `${NOT_BUILT_START}${request}, because the ${fast} is only for ${kind}.`;
// The request of OUTSIDE_LINE in place of words that the check of the report rejects.
const OUTSIDE_REPLACED = 'a request that this report cannot show';
// The text of a line of ## Replies that the check of the report rejects.
const REPLY_REPLACED = 'a reply that this report cannot show';
// The most characters of the text of a line of ## Replies.
const REPLY_TEXT = 500;
// The line of ## Escalation that every escalation has, and the text of a line under its ###
// heading that the check of the report refuses.
const NOT_SENT = 'The run sent no change to the destination for review.';
const WHY_REPLACED = 'a line that the report cannot contain; see the output of the run';
// The most lines under the ### heading of ## Escalation.
const WHY_LINES = 20;
// The folder of the pictures of pages that film pages takes, in the artifact folder, the most
// bytes of its list of paths, and the address paths that a line of the report shows: a / and
// the characters of a URL path, with the letters of any language, and none that Markdown reads as
// code or HTML. The check of the report still refuses a line with a link.
const PAGES_FOLDER = path.join('.film', 'pages');
const PAGES_BYTES = 64 * 1024;
const PAGE_PATH = /^\/[\p{L}\p{M}0-9._~%/?=&#:@+,;!$'()*[\]-]{0,200}$/u;

module.exports = (lib) => {
  const {
    FINDINGS_BYTES, FINDINGS_FIX, Missing, POINT_TEXT, cells, cut, isObject, lines, parseJson,
    plainText, plural, readFile, readLimited, readOpen, schema, sections, trackName,
  } = lib;
  const LEDGER = schema.load(SCHEMAS, 'build-ledger');
  const { headsOf } = require('./start.cjs')(lib);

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
  // the open-findings.json beside the inputs.json inputs, { round, reviewers, findings,
  // accepted }, or null when inputs or the file is missing. reviewers are the reviewers of those
  // findings, and accepted the findings that a person accepted.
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
      round, findings: open, accepted: findings.filter((one) => one.state === 'accepted'),
      reviewers: [...new Set(open.filter((one) => one.source.kind === 'reviewer')
        .map((one) => one.source.name))],
    };
  }

  // roundText returns the lines of ### Round <N> of round, as readRound returns it.
  function roundText(round) {
    const out = [`### Round ${round.round}`, ''];
    if (round.reviewers.length) out.push(`Reviewers: ${round.reviewers.join(', ')}.`, '');
    if (!round.findings.length) {
      out.push('No open finding.');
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

  // leftOut reads each list `Left out:` of report as { items, unread }: the lines `- <item>:
  // <risk>` or `* <item>: <risk>` after the header, blank lines skipped, up to the next
  // heading or the end. An indented line after an item belongs to that item. unread is null, or
  // the report from the header line of the first list that it cannot read to its end, as one
  // line. A line that reads as a header in another spelling is such a list, not an absent one.
  function leftOut(report) {
    const rows = report.replace(/\r\n?/g, '\n').split('\n');
    const items = [];
    const flawed = [];
    const bullet = /^[-*] /;
    rows.forEach((row, at) => {
      const head = /^(?:\*\*)?Left out:(?:\*\*)?[ \t]*(.*)$/.exec(row.trimEnd());
      if (!head) {
        const bare = row.replace(/^[#*\s]+|[#*\s]+$/g, '');
        if (/^left out\**:?\**(?:\s*none\.?)?$/i.test(bare) || /^left out\**\s*:/i.test(bare)) {
          flawed.push(at);
        }
        return;
      }
      const none = /^(?:\*\*)?none\.?$/i.test(head[1]);
      if (head[1] && !none) {
        flawed.push(at);
        return;
      }
      let next = at + 1;
      while (next < rows.length && rows[next].trim() === '') next += 1;
      if (/^\s+[-*] /.test(rows[next] || '')) {
        flawed.push(at);
        return;
      }
      const found = [];
      let other = false;
      for (; next < rows.length && !rows[next].startsWith('#'); next += 1) {
        if (rows[next].trim() === '') continue;
        if (bullet.test(rows[next])) found.push(rows[next].slice(2).trim());
        else if (found.length && /^\s/.test(rows[next])) {
          found[found.length - 1] += ` ${rows[next].trim()}`;
        } else {
          other = true;
          break;
        }
      }
      // none with items, and no none with no item or with a line that is no item.
      if (none ? found.length : other || !found.length) flawed.push(at);
      else items.push(...found);
    });
    return { items, unread: flawed.length ? rows.slice(flawed[0]).join(' ')
      .replace(/\s+/g, ' ') : null };
  }

  // stateAt returns the result, green or red, of the locked check on commit in the newest
  // record of `run locked` on that commit with no uncommitted change, or unknown. A record of
  // `run locked --second-run` ran in a copy, so it counts for nothing here.
  function stateAt(records, commit, check) {
    let found = 'unknown';
    for (const record of records) {
      if (record.verb !== 'run' || record.kind !== 'locked' || record.second_run === true ||
        record.commit !== commit || record.clean !== true || !Array.isArray(record.checks)) {
        continue;
      }
      const one = record.checks.find((entry) => isObject(entry) &&
        entry.criterion === check.criterion && entry.path === check.path);
      if (one && ['green', 'red'].includes(one.state)) found = one.state;
    }
    return found;
  }

  // gather returns what render needs, or null when the artifact folder has no build
  // ledger. context is the Context of the artifact folder, cwd the working folder, env the
  // environment for git, inputs the path of the inputs.json of the session, or null, kinds
  // the map of the finding kinds of the registry, and plugin the plugin folder, whose harness
  // home lists the other folders of the run. heads has the head of each folder, as headsOf of
  // lib/start.cjs returns them, for the rows of the ledger of each folder.
  function gather({ context, cwd, env, inputs, kinds, plugin }) {
    const ledger = readLedger(context.root);
    if (!ledger) return null;
    const heads = headsOf({ cwd, env, plugin }, 'report-build');
    const head = git.head(cwd, env);
    if (!head) {
      throw new Missing('Run the verb in the checkout of the work.\ngit has no HEAD there.');
    }
    const lock = context.newest('acceptance-lock', 'acceptance-lock.json');
    // A stored lock that the schema refuses counts as no lock (lockCounts of lib/build.cjs).
    const stored = lock ? parseJson(lock.text, `acceptance-lock version ${lock.number}`) : null;
    const locked = stored && lib.lockCounts(stored) ? stored : null;
    const previous = context.history('build-report', FILE);
    const left = leftItems(ledger.steps, heads);
    return {
      left, leftWords: leftNow(context.root, left, context.machine),
      ledger, head, heads, records: readRecords(context.root),
      checks: locked && Array.isArray(locked.checks) ? locked.checks.filter(isObject) : [],
      round: readRound(inputs, kinds), previous: previous ? previous.text : null,
      machine: context.machine, points: pointRows(context, ledger.steps, heads),
      outside: outsidePoints(context, ledger.steps, heads),
      described: lib.changeDescription(context) !== null,
      taken: lib.takenIn(context) !== null, unseen: unseenPages(context.root),
    };
  }

  // outsidePoints returns the points of the newest feedback that the fast track does not
  // build, in their order. One is a point whose sort is OUTSIDE_SORT and that the fast track of
  // now sorted: with a revert that counts in steps, as revertAt of lib/feedback.cjs finds it
  // with heads, only a point whose id is higher than last_point of that row, the highest id
  // when it began. The fast track sorted the points before it, then the work item switched to
  // Standard, whose Shape and criteria take the request. A row with no last_point began with
  // no point. The other is a change that adds a criterion or changes a demo scenario and has
  // not ended, as changeEnded of lib/amended.cjs reads it, whatever its id: Standard sorted it
  // before a switch back to the fast track, which makes no such change (changesCriterion of
  // lib/feedback.cjs).
  function outsidePoints(context, steps, heads) {
    const at = lib.revertAt(steps, heads);
    const since = at < 0 ? 0 : lib.pointNumber(steps[at].last_point);
    return lib.storedFeedback(context).points.filter((point) => isObject(point) &&
      ((point.sort === lib.OUTSIDE_SORT && lib.pointNumber(point.id) > since) ||
        (point.sort === 'criterion-change' && !lib.changesCriterion(point) &&
          !lib.changeEnded(context, point))));
  }

  // newOutside reports whether the build report of the fast track for what gather returned
  // lists more points outside the fast track than the newest version of build-report.md has
  // lines "- Not built: ". The report lists each point that outsidePoints returns, so it
  // compares counts: two points with the same line count as two, and after a revert the newest
  // report, of the Standard track, has none.
  function newOutside(data) {
    const before = (data.previous || '').replace(/\r\n?/g, '\n').split('\n')
      .filter((line) => line.startsWith(NOT_BUILT_START)).length;
    return (data.outside || []).length > before;
  }

  // The word of a criterion change that ended, by its output.
  const CHANGED = { 'acceptance-criteria': 'criterion changed',
    'demo-scenarios': 'scenario changed' };

  // pointRows returns the rows of ## Replies of the standard track for the points of the newest
  // feedback, in its order, each { id, words, word, text }, with words of the point's quote. A
  // fix is fixed, with the reply of its row fix:<id> of the highest pass after the newest
  // revert that counts, as standing of lib/feedback.cjs reads the rows with heads, when that row
  // is done with its commit on the branch (builtRows there), else not built. A point of the sort
  // OUTSIDE_SORT has no row: only the report of the fast track that sorted it lists it, and on
  // Standard, Shape and the criteria take the request. A criterion change is criterion changed
  // or scenario changed when it ended, as changeEnded of lib/amended.cjs reads it, else not
  // changed. A question is answered when the newest questions have its question answered or
  // decided, else not answered. Each row but fixed has the reply that the reply writer wrote
  // for the point, else its change.
  function pointRows(context, steps, heads) {
    const data = lib.storedFeedback(context);
    if (!data.points.length) return [];
    const newest = context.newest('questions', 'questions.json');
    const questions = newest ? parseJson(newest.text, `questions version ${newest.number}`,
      'questions').questions.filter(isObject) : [];
    const rows = lib.standing(steps, heads);
    const done = lib.builtRows(steps, heads);
    return data.points.filter((point) => isObject(point) &&
      point.sort !== lib.OUTSIDE_SORT).map((point) => {
      const id = point.id;
      const words = lib.wordsOf(String(point.quote || ''));
      const text = [point.reply, point.change].find((one) => typeof one === 'string' && one) ||
        '';
      if (point.sort === 'fix') {
        const top = rows.filter((row) => row.id === `fix:${point.id}`)
          .reduce((most, row) => (!most || row.pass > most.pass ? row : most), null);
        return done.includes(top) && top.reply
          ? { id, words, word: 'fixed', text: top.reply.reason }
          : { id, words, word: 'not built', text };
      }
      if (point.sort === 'criterion-change') {
        const ended = lib.changeEnded(context, point) && CHANGED[point.output];
        return { id, words, word: ended || 'not changed', text };
      }
      const question = questions.find((one) => one.id === point.question);
      const answered = Boolean(question) && ['answered', 'decided'].includes(question.state);
      return { id, words, word: answered ? 'answered' : 'not answered', text };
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

  // repliesText returns the lines of ## Replies, one per row { id, words, word, text }, in the
  // order of rows: `- <id>, <word>: <text>`, or `- <id>, "<words>", <word>: <text>` for a row
  // with words, the text cut at 500 characters, or "No reply." with no row. When the check of the
  // report rejects the line, the words are "…", because the words of a person can have a link
  // or a path that the report cannot contain; when it still rejects the line, the text is
  // replaced too.
  function repliesText(rows, machine) {
    if (!rows.length) return ['No reply.'];
    return rows.map(({ id, words, word, text }) => {
      const head = (quoted) => (words === undefined ? id : `${id}, "${quoted}"`);
      const reply = cut(plainText(text), REPLY_TEXT);
      const line = `- ${head(words)}, ${word}: ${reply}`;
      if (!refused(line, machine)) return line;
      const plain = `- ${head('…')}, ${word}: ${reply}`;
      return words !== undefined && !refused(plain, machine) ? plain
        : `- ${head('…')}, ${word}: ${REPLY_REPLACED}`;
    });
  }

  // leftItems returns { id, key, text, raw } of each part that the reports of the ledger rows after
  // the newest revert that counts left out, as standing of lib/feedback.cjs reads them with
  // heads. A done row that builtRows there leaves out has none. The key, `<step>, pass <N>, item
  // <n>`, names the part for good, as a row that ended never changes. A list that leftOut cannot
  // read gives one entry with the text null, and the report goes on: a stop would loop. raw is
  // for an agent alone, so it has all words of the part or of that list, and text is cut.
  function leftItems(rows, heads) {
    const built = lib.builtRows(rows, heads);
    return lib.standing(rows, heads).flatMap((row) => {
      if (row.state === 'done' && !built.includes(row)) return [];
      const read = leftOut(row.report || '');
      const parts = read.items.map(plainText).filter(Boolean)
        .map((raw) => ({ text: cut(raw, POINT_TEXT), raw }));
      if (read.unread !== null) parts.push({ text: null, raw: plainText(read.unread) });
      return parts.map((part, at) => ({ id: row.id, ...part,
        key: `${row.id}, pass ${row.pass}, item ${at + 1}` }));
    });
  }

  // leftNow returns the lines of the parts of items that the work still does not have, in the
  // words of LEFT_FILE of root, or null when that list does not count: it is missing, it does
  // not have exactly one line for each part, or the check of the report refuses a line of it.
  function leftNow(root, items, machine) {
    const bytes = regular(path.join(root, LEFT_FILE), LEFT_BYTES);
    if (!bytes) return null;
    const found = bytes.toString('utf8').replace(/\r\n?/g, '\n').split('\n')
      .filter((line) => line.trim()).map((line) => LEFT_LINE.exec(line));
    const words = new Map(found.map((one) => (one ? [one[1], one[2]] : [null, null])));
    if (found.length !== items.length || !items.every((one) => words.has(one.key))) return null;
    const out = items.map((one) => words.get(one.key)).filter((one) => !BUILT.test(one))
      .map((one) => `- ${cut(plainText(one), POINT_TEXT)}`);
    return out.some((line) => line === '- ' || refused(line, machine)) ? null : out;
  }

  // leftLine returns the line of a part as its step wrote it. When the check of the report
  // refuses the line, each word that it refuses, such as a path of the machine or a link that is
  // not https://, is "…", and the whole text is REPLACED when it still refuses the line.
  function leftLine({ id, text }, machine) {
    if (text === null) return `- ${id}: ${UNREAD}`;
    const line = `- ${id}: ${text}`;
    if (!refused(line, machine)) return line;
    const plain = `- ${id}: ${text.split(' ')
      .map((word) => (refused(word, machine) ? '…' : word)).join(' ')}`;
    return refused(plain, machine) ? `- ${id}: ${REPLACED}` : plain;
  }

  // leftSection returns [heading, lines] of the parts left out for what gather returned, or null
  // with none. The heading LEFT has the parts still not built, then the lines more, which no
  // step builds. When the list of the submission writer does not count, LEFT_ENDED has the list
  // of each step, so the report never says that nothing is left out without a check of it.
  function leftSection({ left, leftWords, machine }, more = []) {
    const lines = [...(leftWords || left.map((one) => leftLine(one, machine))), ...more];
    if (!lines.length) return null;
    return [leftWords || !left.length ? LEFT : LEFT_ENDED, lines];
  }

  // summaryText returns the paragraph of ## Summary, from the records alone: the steps whose
  // newest pass is in built, the rows that builtRows of lib/feedback.cjs returns, out of the
  // steps of rows, those that standing there returns, and the locked checks green on the head,
  // as the column Head of ## Checks has them. described is true for a work item with no
  // acceptance criteria.
  function summaryText({ rows, built, results, described }) {
    const newest = new Map(rows.map((row) => [row.id, row]));
    const done = [...newest.values()].filter((row) => built.includes(row)).length;
    const steps = newest.size ? `**${done} of ${plural(newest.size, 'step')}** done.`
      : '**No step** ran.';
    const green = results.filter((one) => one.head === 'green').length;
    const checks = results.length
      ? `**${green} of ${plural(results.length, 'acceptance check')}** green.`
      : described ? 'The work item has no acceptance criteria.'
        : 'The build has no acceptance check.';
    return `${steps} ${checks}`;
  }

  // render returns the text of build-report.md of the standard track for what gather
  // returned.
  function render(data) {
    const { ledger, head, heads, records, checks, round } = data;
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
    // Each other folder of the run with a row adds a column Folder in Steps, empty for the
    // working folder: a run with one folder reads as before.
    const folderOf = (row) => (typeof row.folder === 'string' ? row.folder : '.');
    const folderCell = (row) => (folderOf(row) === '.' ? '' : folderOf(row));
    const others = [...new Set(rows.map(folderOf))].filter((name) => name !== '.');
    // The Start and Head results of each locked check, as ## Checks lists them. Start is the
    // result on the start commit: green for a check that the lock has as already met, and for
    // a check of a criterion that the newest done row checks has in already_met, which passed
    // in run locked there whatever its lock entry says; else red for a check that failed
    // there, and unknown for one that did not run. Head is its result on the head commit.
    const met = new Set((rows.findLast((row) => row.id === 'checks' &&
      row.state === 'done') || {}).already_met || []);
    const results = checks.map((check) => ({ check,
      start: check.already_met === true || met.has(check.criterion) ? 'green'
        : check.failed_with > 0 ? 'red' : 'unknown',
      head: stateAt(records, head, check) }));
    const returns = rounds.filter((one) => one.blocking).length;
    const standing = lib.standing(rows, heads);
    const built = lib.builtRows(rows, heads);
    out.push(['Summary', [summaryText({ rows: standing, built, results,
      described: data.described })]]);
    // Role, Tier and Model have one value per agent start of the row, in the order of the
    // starts, or none. A model that fails the check of the report, such as a link that is
    // not https://, is unknown: a done row never changes, so the check would fail each run.
    const each = (row, value) => (row.attempts.length
      ? row.attempts.map(value).join(', ') : 'none');
    const model = (one) => (refused(one.model, data.machine) ? 'unknown' : one.model);
    out.push(['Steps', rows.length
      ? table(['Step', ...(others.length ? ['Folder'] : []), 'Pass', 'Kind', 'State', 'Commit',
        'Role', 'Tier', 'Model'], rows.map((row) => [row.id,
        ...(others.length ? [folderCell(row)] : []), row.pass, row.kind, row.state,
        row.commit || 'none', each(row, (one) => one.role), each(row, (one) => one.tier),
        each(row, model)]))
      : ['No step.']]);
    out.push(['Review rounds', [
      ...(rounds.length ? rounds.flatMap((one) => [one.text, ''])
        : ['No review round.', '']), CLOSING]]);
    // A row of built of a fix of a finding has the builder's reply, which qory posts. The
    // points of feedback follow, each with the word of its end.
    out.push(['Replies', repliesText([...built.filter((row) =>
      row.reply && /^fix:f/.test(row.id)).map((row) => ({
      id: row.id.replace(/^fix:/, ''),
      word: row.reply.kind, text: row.reply.reason })), ...(data.points || [])],
    data.machine)]);
    out.push(['Checks', [
      ...(results.length ? table(['Check', 'Start', 'Head'], results.map((one) => [
        `${one.check.criterion}: ${one.check.path}`, one.start, one.head]))
        : [data.described ? NO_CRITERIA : NO_CHECKS])]]);
    out.push(['Counts', [
      `- **Replayed steps**: ${rows.reduce((sum, row) => sum + row.replays, 0)}`,
      `- **Review rounds**: ${count}`, `- **Returns**: ${returns}`]]);
    // The newest pass of a step counts. One that is done, but not built, has its commit on no
    // branch.
    const open = [...new Map(standing.map((row) => [row.id, row])).values()]
      .filter((row) => !built.includes(row));
    if (open.length) {
      out.push(['Not finished', open.map((row) =>
        `- ${row.id}: ${row.state === 'done' ? 'not on the branch' : row.state}`)]);
    }
    const left = leftSection(data);
    if (left) out.push(left);
    const unseen = unseenLines(data.unseen || [], data.machine);
    if (unseen.length) out.push([UNSEEN, unseen]);
    return `${out.map(([title, body]) => `## ${title}\n\n${body.join('\n')}`).join('\n\n')}\n`;
  }

  // filmedPages returns { path, name, files, why } of each page that film pages had to take
  // pictures of, in the order of its list, PAGES_FILE in .film/pages/ of the artifact folder root,
  // with files the names of its pictures that are regular files there, or that the list has as
  // those of the stage, and why the reason that the list has for a page with no picture, or empty.
  // A missing or unreadable list gives no page, and so does a path that PAGE_PATH does not match
  // and that is no name of plainName.
  // shortcut: the list shows the pictures that film pages took in this session, not those that
  // the push stored: the session removes the folder at its start, and the pictures of a page
  // whose push fails. Replace it with the pushed versions when the session pulls them before
  // report-build.
  function filmedPages(root) {
    const folder = path.join(root, PAGES_FOLDER);
    const regular = (file) => {
      try {
        return fs.lstatSync(file).isFile();
      } catch {
        return false;
      }
    };
    const file = path.join(folder, PAGES_FILE);
    let pages;
    try {
      if (!regular(file) || fs.statSync(file).size > PAGES_BYTES) return [];
      ({ pages } = JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch {
      return [];
    }
    if (!Array.isArray(pages)) return [];
    return pages.filter((one) => isObject(one) && typeof one.path === 'string' &&
      (PAGE_PATH.test(one.path) || plainName(one.path) === one.path) &&
      PAGES_NAME.test(one.name)).map((one) => ({ path: one.path, name: one.name,
      files: PAGE_WIDTHS.map((width) => pictureFile(one.name, width))
        .filter((name) => regular(path.join(folder, name)) ||
          (Array.isArray(one.files) && one.files.includes(name))),
      why: typeof one.why === 'string' ? one.why : '' }));
  }

  // picturedPages returns { path, name, widths } of each page of filmedPages with a picture, with
  // the widths of its pictures.
  const picturedPages = (root) => filmedPages(root).filter((one) => one.files.length)
    .map(({ path: page, name, files }) => ({ path: page, name, widths: PAGE_WIDTHS
      .filter((width) => files.includes(pictureFile(name, width))) }));

  // unseenPages returns { words, why } of each page of filmedPages that lacks a picture: words is
  // what lacking of lib/page-names.cjs returns, and why the reason of a page with none.
  const unseenPages = (root) => filmedPages(root).map((one) => ({
    words: lacking(one, one.files), why: one.files.length ? '' : one.why }))
    .filter((one) => one.words);

  // unseenLines returns the lines of the section UNSEEN for pages, what unseenPages returned:
  // one for each page, with its reason, or without it when the check of the report refuses that,
  // with machine as the pattern of context.machine, and none when it refuses the page too.
  const unseenLines = (pages, machine) => pages.flatMap(({ words, why }) =>
    [...(why ? [`- ${words}: ${why}`] : []), `- ${words}`]
      .filter((line) => !refused(line, machine)).slice(0, 1));

  // Where a member finds the pictures of a page in Qory Apiary: the stage tab of Build lists
  // each output under the heading Outputs, a version of a named artifact as its type and name,
  // such as "screenshot page-orders v1".
  //
  // pageLines returns the line of the build report of the fast track for each page of pages,
  // and leaves out each line that the check of the report refuses, such as one with a path of
  // the machine or a link, with machine as the pattern of context.machine.
  function pageLines(pages, machine) {
    return pages.map((one) => `Check the pictures of the changed page ${one.path} at ` +
      `${listed(one.widths)} pixels wide, in screenshot ${one.name} under Outputs of Build.`)
      .filter((line) => !refused(line, machine));
  }

  // outsideLines returns the lines of ## Left out of the fast track for points, as
  // outsidePoints returns them, in their order, with kind the kind words of the proposal: the
  // change of the point without its end mark, or OUTSIDE_REPLACED when the check of the report
  // refuses the line, with machine as the pattern of context.machine.
  function outsideLines(points, kind, machine) {
    const fast = trackName(lib.TRACK_LISTS.track);
    return points.map((point) => {
      const request = cut(plainText(String(point.change || '')), POINT_TEXT)
        .replace(/[.!?\u2026]+$/, '');
      const line = OUTSIDE_LINE(request || OUTSIDE_REPLACED, fast, kind);
      return refused(line, machine) ? OUTSIDE_LINE(OUTSIDE_REPLACED, fast, kind) : line;
    });
  }

  // checksTitle returns the title of the first section of the report of the fast track, and
  // kindCheck the check of its first row. A proof that reads only the paths of the changed files
  // (fileRules of lib/short-path.cjs) says which files changed, not that the change is kind.
  const rulesOf = (kind) => lib.fileRules(lib.TRACK_LISTS, kind);
  const checksTitle = (kind) => (rulesOf(kind) ? CHANGED_FILES : `${CHECKS}${kind}`);
  function kindCheck(kind) {
    const rules = rulesOf(kind);
    if (!rules) return `The change is ${kind}`;
    const files = [rules.listed ? 'listed files' : null, rules.files].filter(Boolean);
    return `Only ${files.join(', ')} and documents changed`;
  }

  // strayText returns the text of the point for count changed files outside the kind of rules,
  // as fileRules returns them.
  const strayText = (count, rules) => `The change touches ${plural(count, 'file')} that ` +
    `${rules.listed ? 'the proposal does not list'
      : count === 1 ? `is not a ${rules.files.replace(/s$/, '')}` : `are not ${rules.files}`}.`;

  // renderFast returns the text of build-report.md of the fast track for what gather returned and
  // the kind words of the change, as `a document`: an opening, then the section of checksTitle,
  // ## Not run and the section of leftSection, which has the outsideLines after the parts
  // that the steps left out, and the section UNSEEN when a page lacks a picture. The caller has
  // proved the kind, so each check passed. Its short commit id has 12 characters, as the lines
  // of the proof print it. After the table of the checks, a line for each page of pages, what
  // picturedPages returns, asks the member to check its pictures.
  // With escalated, what escalation returned, the report is that of a session that went to a
  // member: its title says so, it has no opening, each check has its result, and
  // ## Escalation is the last section.
  //
  // The title has "Fast track", the name of the track fast-track in process.yaml.
  // shortcut: the opening has no line with the link to the pull request. The link comes back
  // only when the delivery changes: qory sends the pull request after the gate, so the session
  // cannot know it.
  // shortcut: ## Escalation names the last commit by its id, not by a link: the input file has
  // no link to a pushed commit. Replace the id when qory gives the session that link.
  function renderFast(data, kind, escalated = null, pages = []) {
    const left = leftSection(data, outsideLines(data.outside || [], kind, data.machine));
    const shots = pageLines(pages, data.machine);
    const unseen = unseenLines(data.unseen || [], data.machine);
    return [
      ...(escalated ? [escalationTitle(), '']
        : ['# Build report: Fast track', '',
          `The change is ${kind}, made on commit ${data.head.slice(0, 12)}.`, '']),
      `## ${checksTitle(kind)}`, '',
      ...table(['Check', 'Result'], [
        [kindCheck(kind), escalated ? escalated.kind : 'passed'],
        // The proof checks no sensitive area for a kind with any_file.
        ...(lib.kindIs(lib.TRACK_LISTS, kind, 'any_file') ? []
          : [[lib.mayTouch(lib.TRACK_LISTS, kind).length
            ? 'Each changed file in a sensitive area is one that you approved'
            : 'No changed file is in a sensitive area', escalated ? escalated.area : 'passed']])]),
      '',
      ...(shots.length ? [...shots, ''] : []),
      '## Not run', '',
      `- Shape: a member picked the Fast track in Explore, for ${kind}.`,
      '- The build plan: the checks of the kind replace it.',
      '',
      ...(left ? [`## ${left[0]}`, '', ...left[1], ''] : []),
      ...(unseen.length ? [`## ${UNSEEN}`, '', ...unseen, ''] : []),
      ...(escalated ? ['## Escalation', '', escalated.text,
        `${NOT_SENT}${escalated.pushed ? " Its commits are on the work item's branch; the " +
          `last one is ${data.head.slice(0, 12)}.` : ''}`, '',
        whyHeading(), '', ...escalated.why, ''] : [])].join('\n');
  }

  // The heading of the part of ## Escalation with the evidence, and the title of the report
  // of a session that escalated, with the name of the track of short-path.json. ## Escalation
  // lists no step for the member: the buttons of the escalation are the steps.
  const whyHeading = () =>
    `### Why the change is not for the ${trackName(lib.TRACK_LISTS.track)}`;
  const escalationTitle = () =>
    `# Build report: not a ${trackName(lib.TRACK_LISTS.track)} change`;

  // The start of the point of a finding that a review of the fast track writes for a change
  // that can alter what the product does (agents/code-reviewer.md).
  const outside = () => `Not a ${lib.TRACK_LISTS.track} change:`;

  // answered is true when a member asked for another try after a pass went to a member for a
  // finding of a review. Both hold: the newest pass of the step has the id of a note that the
  // newest pass with escalated does not have, and no pass ended done since that pass. step
  // begin --notes writes the ids of the notes of a pass as notes, and step end --escalated
  // writes escalated. A newest pass that has escalated is that pass, so it is not answered.
  function answered(data) {
    const all = data.ledger.steps;
    const rows = all.length ? all.filter((row) => row.id === all.at(-1).id) : [];
    const now = rows.at(-1);
    if (!now || now.escalated) return false;
    const at = rows.findLastIndex((row) => row.escalated);
    if (at < 0 || rows.slice(at + 1).some((row) => row.state === 'done')) return false;
    const had = new Set(rows[at].notes || []);
    return (now.notes || []).some((id) => !had.has(id));
  }

  // passes reports whether text passes the check of a point, as check points runs it, and
  // whether the check of the report takes text as a line.
  function passes(text, machine) {
    const run = new lib.Run(null);
    lib.pointCheck(run, { text, action: 'run_again' }, 1, new Set());
    return !run.findings.length && !refused(text, machine);
  }

  // escalation returns why a session of the fast track goes to a member, or null with no
  // cause: { cause, text, pushed, kind, area, why }. data is what gather returned, kind
  // the kind words of the proposal, and proof what lib.prove returned for the commits of the
  // session. With kind null, ## Track of the approved proposal has no kind, and the cause is
  // track: the session began no step, so it reads neither data nor proof and has no report.
  // Otherwise the first cause that holds is the one: review, an open finding whose point
  // starts with outside(); area, a changed path in a sensitive area; check, a proof that could
  // not finish; kind, any other finding of the proof. text is the text of the one point,
  // which has no fix; kind and area are the results of those checks of the commits for the
  // table of the report: passed, failed or did not finish; pushed is true when qory pushed
  // every commit of the work item, which holds only while the proof finds nothing in the
  // commits of the session; why has the lines under the ### heading.
  // A finding of a review is no cause while answered(data) holds: the member asked for
  // another try with a note. While the newest pass is running, its agent has not run, so
  // the proof of the commits is no cause yet: the session asks before it starts the agent.
  // The text of the point of a review has the words of the finding only when the point then
  // passes the check of a point and the check of the report.
  function escalation(data, kind, proof) {
    if (!kind) {
      return { cause: 'track', why: [],
        text: `The approved proposal has no ${trackName(lib.TRACK_LISTS.track)} change.` };
    }
    const rules = rulesOf(kind);
    const now = data.ledger.steps.at(-1);
    const begun = Boolean(now && now.state === 'running');
    const areas = begun ? [] : proof.areas || [];
    const failed = begun || proof.empty ? [] : proof.findings;
    const review = answered(data) ? [] : ((data.round && data.round.findings) || [])
      .filter((one) => one.point.startsWith(outside()));
    const shown = (line) => {
      const text = cut(plainText(line), POINT_TEXT);
      return `- ${refused(`- ${text}`, data.machine) ? WHY_REPLACED : text}`;
    };
    const capped = (all) => (all.length > WHY_LINES
      ? [...all.slice(0, WHY_LINES - 1), `- ${all.length - WHY_LINES + 1} more lines`] : all);
    // The proof could not finish: no time left, a tool or a git that the machine lacks, or
    // too many files. What it did not check has no result in the table of the report.
    const stopped = begun || proof.empty ? [] : proof.stopped || [];
    const strays = begun ? 0 : proof.strays || 0;
    const UNFINISHED = 'did not finish';
    const result = (passed) => (passed ? 'passed' : 'failed');
    const base = { pushed: !failed.length,
      kind: stopped.length ? UNFINISHED : result(failed.length <= areas.length && !strays),
      area: areas.length ? 'failed' : stopped.length && !proof.areas ? UNFINISHED : 'passed' };
    if (review.length) {
      const clause = plainText(review[0].point.slice(outside().length)).replace(/[.!?]+$/, '');
      const start = rules ? 'The change does more than the proposal states'
        : 'The change can alter what the product does';
      const full = `${start}: ${clause}.`;
      return { ...base, cause: 'review',
        text: clause && passes(full, data.machine) ? full : `${start}.`,
        why: capped(review.flatMap((one) => [
          shown(`Finding${one.file ? `, ${one.file}${one.line ? ` line ${one.line}` : ''}` : ''}` +
            `: ${one.point}`),
          ...(one.proof ? [shown(`Evidence: ${one.proof}`)] : [])])) };
    }
    if (!failed.length) return null;
    // Under the heading, a finding of the proof is its cause, the lines after its first line,
    // which is the fix for the agent.
    const why = capped(failed.map((one) => {
      const [first, ...cause] = one.split('\n');
      return shown(cause.length ? cause.join(' ') : first);
    }));
    // A file in an area that the kind may touch is there only because ## Track does not list it.
    const closed = areas.filter((name) => !strays ||
      !lib.mayTouch(lib.TRACK_LISTS, kind).includes(name));
    if (closed.length) {
      return { ...base, cause: 'area', why,
        text: `The change touches ${closed[0]}, a sensitive area.` };
    }
    if (stopped.length) {
      return { ...base, cause: 'check', why,
        text: `The check of the change could not finish: ${stopped[0]}.` };
    }
    if (strays) return { ...base, cause: 'kind', why, text: strayText(strays, rules) };
    const one = failed.length === 1;
    return { ...base, cause: 'kind', why,
      text: `The change is not ${kind}: ${failed.length} of its changes ${one ? 'is' : 'are'} ` +
        'of another kind.' };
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

  return { BUILD_REPORT_FILE: FILE, CHANGED_FILES, CHECKS, LEFT_FILE, NOT_SENT, UNSEEN, answered,
    checksTitle, escalation,
    escalationTitle,
    gatherReport: gather, leftItems, leftOut, newOutside, picturedPages, readLedger, readRecords,
    refused, renderFast, readRound, renderReport: render,
    repliesText, splitReport: split, whyHeading };
};
