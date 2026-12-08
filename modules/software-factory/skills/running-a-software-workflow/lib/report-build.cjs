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

const { PAGE_WIDTHS, PAGES_FILE } = require('./capture.cjs');
const git = require('./git.cjs');
const { SCHEMAS, firstStage, trackIds, trackStage } = require('./template.cjs');

const FILE = 'build-report.md';
// The last line of ## Review rounds.
const CLOSING = 'The result of the last round is in the review in Qory Apiary, not in this report.';
// The text of an item of ## Left out that the check of the report refuses.
const REPLACED = "an item that the report cannot contain; see the row's report in the ledger";
// The item of ## Left out for a row with a list `Left out:` that leftOut cannot read.
const UNREAD =
  "a list Left out: that the report cannot read; see the row's report in the ledger";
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
// the characters of a URL path, with none that Markdown reads as code, a link or HTML.
const PAGES_FOLDER = path.join('.film', 'pages');
const PAGES_BYTES = 64 * 1024;
const PAGE_PATH = /^\/[A-Za-z0-9._~%/?=&#:@+,;!$'()*-]{0,200}$/;
// Where a member finds the pictures of pages in Qory Apiary: the stage tab of Build lists
// each output under the heading Outputs, a version of a named artifact as its type and name,
// such as "screenshot pages v1".
const PICTURES_PLACE = 'screenshot pages under Outputs of Build';

module.exports = (lib) => {
  const {
    FINDINGS_BYTES, FINDINGS_FIX, Missing, POINT_TEXT, cells, cut, isObject, lines, parseJson,
    plainText, readFile, readLimited, readOpen, schema, sections, trackName,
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
      machine: context.machine, points: pointRows(context, ledger.steps, head),
      outside: outsidePoints(context, ledger.steps, head),
    };
  }

  // outsidePoints returns the points of the newest feedback that the fast track does not
  // build, in their order. One is a point whose sort is OUTSIDE_SORT and that the fast track of
  // now sorted: with a revert that counts in steps, as revertAt of lib/feedback.cjs finds it
  // with head, only a point whose id is higher than last_point of that row, the highest id
  // when it began. The fast track sorted the points before it, then the work item switched to
  // Standard, whose Shape and criteria take the request. A row with no last_point began with
  // no point. The other is a criterion change that has not ended, as changeEnded of
  // lib/amended.cjs reads it, whatever its id: Standard sorted it before a switch back to the
  // fast track, which changes no criteria.
  function outsidePoints(context, steps, head) {
    const at = lib.revertAt(steps, head);
    const since = at < 0 ? 0 : lib.pointNumber(steps[at].last_point);
    return lib.storedFeedback(context).points.filter((point) => isObject(point) &&
      ((point.sort === lib.OUTSIDE_SORT && lib.pointNumber(point.id) > since) ||
        (point.sort === 'criterion-change' && !lib.changeEnded(context, point))));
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
  // revert that counts, as standing of lib/feedback.cjs reads the rows with head, when that row
  // is done, else not built. A point of the sort OUTSIDE_SORT has no row: only the report of
  // the fast track that sorted it lists it, and on Standard, Shape and the criteria take the
  // request. A criterion change is criterion changed or scenario changed when it ended, as
  // changeEnded of lib/amended.cjs reads it, else not changed. A question is answered when the
  // newest questions have its question answered or decided, else not answered. Each row but
  // fixed has the reply that the reply writer wrote for the point, else its change.
  function pointRows(context, steps, head) {
    const data = lib.storedFeedback(context);
    if (!data.points.length) return [];
    const newest = context.newest('questions', 'questions.json');
    const questions = newest ? parseJson(newest.text, `questions version ${newest.number}`,
      'questions').questions.filter(isObject) : [];
    const rows = lib.standing(steps, head);
    return data.points.filter((point) => isObject(point) &&
      point.sort !== lib.OUTSIDE_SORT).map((point) => {
      const id = point.id;
      const words = lib.wordsOf(String(point.quote || ''));
      const text = [point.reply, point.change].find((one) => typeof one === 'string' && one) ||
        '';
      if (point.sort === 'fix') {
        const top = rows.filter((row) => row.id === `fix:${point.id}`)
          .reduce((most, row) => (!most || row.pass > most.pass ? row : most), null);
        return top && top.state === 'done' && top.reply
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
  // with words, the text cut at 500 characters, or "None." with no row. When the check of the
  // report rejects the line, the words are "…", because the words of a person can have a link
  // or a path that the report cannot contain; when it still rejects the line, the text is
  // replaced too.
  function repliesText(rows, machine) {
    if (!rows.length) return ['None.'];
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

  // leftLines returns the lines of ## Left out of the ledger rows after the newest revert that
  // counts, as standing of lib/feedback.cjs reads them with head, or none of them. An item that
  // the check of the report fails, such as a path of the machine or a link that is not
  // https://, is replaced. A list that leftOut cannot read adds one line and the report goes
  // on: a done row never changes, so a stop would loop.
  function leftLines(rows, machine, head) {
    return lib.standing(rows, head).flatMap((row) => {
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
    // A done row of a fix of a finding after the newest revert that counts has the builder's
    // reply, which qory posts. The points of feedback follow, each with the word of its end.
    out.push(['Replies', repliesText([...lib.standing(rows, head).filter((row) =>
      row.state === 'done' && row.reply && /^fix:f/.test(row.id)).map((row) => ({
      id: row.id.replace(/^fix:/, ''),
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
    const left = leftLines(rows, data.machine, head);
    out.push(['Left out', left.length ? left : ['none']]);
    return `${out.map(([title, body]) => `## ${title}\n\n${body.join('\n')}`).join('\n\n')}\n`;
  }

  // picturedPages returns the address paths of the pages that film pages took pictures of, in
  // the order of its list: each path of PAGES_FILE in .film/pages/ of the artifact folder root
  // whose picture pages-<N>-<width>.png is a regular file there at each width of PAGE_WIDTHS.
  // A missing or unreadable list, and a path that PAGE_PATH does not match, give no page.
  // shortcut: the list shows the pictures that film pages took in this session, not those that
  // the push stored: the session removes the folder at its start and when the push fails.
  // Replace it with the pushed version of screenshot pages when the session pulls it before
  // report-build.
  function picturedPages(root) {
    const folder = path.join(root, PAGES_FOLDER);
    const regular = (file) => {
      try {
        return fs.lstatSync(file).isFile();
      } catch {
        return false;
      }
    };
    const file = path.join(folder, PAGES_FILE);
    let paths;
    try {
      if (!regular(file) || fs.statSync(file).size > PAGES_BYTES) return [];
      ({ paths } = JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch {
      return [];
    }
    if (!Array.isArray(paths)) return [];
    return paths.filter((one, at) => typeof one === 'string' && PAGE_PATH.test(one) &&
      PAGE_WIDTHS.every((width) => regular(path.join(folder, `pages-${at + 1}-${width}.png`))));
  }

  // pageLines returns the line of the build report of the fast track for each page of pages,
  // and leaves out each line that the check of the report refuses, such as one with a path of
  // the machine or a link, with machine as the pattern of context.machine.
  function pageLines(pages, machine) {
    const widths = `${PAGE_WIDTHS.slice(0, -1).join(', ')} and ${PAGE_WIDTHS.at(-1)}`;
    return pages.map((one) => `Check the pictures of the changed page ${one} at ${widths} ` +
      `pixels wide, in ${PICTURES_PLACE}.`).filter((line) => !refused(line, machine));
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

  // renderFast returns the text of build-report.md of the fast track for what gather returned
  // and the kind words of the change, as `a document`: an opening, then ## Checks that the
  // change is <kind>, ## Not run and ## Left out, which lists the outsideLines after the items
  // of the ledger rows. The caller has proved the kind, so each check passed. Its short commit
  // id has 12 characters, as the lines of the proof print it. After the table of the checks, a
  // line for each page of pages, what picturedPages returns, asks the member to check its
  // pictures.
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
    const left = [...leftLines(data.ledger.steps, data.machine, data.head),
      ...outsideLines(data.outside || [], kind, data.machine)];
    const shots = pageLines(pages, data.machine);
    const words = escalated && escalationWords();
    return [
      ...(escalated ? [escalationTitle(words), '']
        : ['# Build report: Fast track', '',
          `The change is ${kind}, made on commit ${data.head.slice(0, 12)}.`, '']),
      `## Checks that the change is ${kind}`, '',
      ...table(['Check', 'Result'], [
        [`The change is ${kind}`, escalated ? escalated.kind : 'passed'],
        ['No changed file is in a sensitive area', escalated ? escalated.area : 'passed']]), '',
      ...(shots.length ? [...shots, ''] : []),
      '## Not run', '',
      `- Shape: a member picked the Fast track in Explore, for a change that is ${kind}.`,
      '- The build plan and the acceptance checks: the checks of the kind replace them.',
      "- Verify's run: a member checks the change and approves it.", '',
      '## Left out', '',
      ...(left.length ? left : ['none']), '',
      ...(escalated ? ['## Escalation', '', chooseLine(words), escalated.text,
        `${NOT_SENT}${escalated.pushed ? " Its commits are on the work item's branch; the " +
          `last one is ${data.head.slice(0, 12)}.` : ''}`, '',
        whyHeading(words), '', ...escalated.why, ''] : [])].join('\n');
  }

  // The words of an escalation of the fast track, each from the tracks and the stages of
  // process.yaml: fast is the name of the track of short-path.json, name the name of the first
  // other track, and switches has { name, stage } for each other track, with the first stage
  // that the track runs. A process with no other track, or with no such stage, throws Missing.
  function escalationWords() {
    const track = lib.TRACK_LISTS.track;
    const switches = trackIds().filter((id) => id !== track)
      .map((id) => ({ name: trackName(id), stage: firstStage(id) }));
    const stage = trackStage(track);
    if (!switches.length || !stage || switches.some((one) => !one.stage)) {
      throw new Missing('Give process.yaml a second track, a stage that it runs after the ' +
        `gate with the tracks, and a stage with a part for ${track}.\nThe escalation of ` +
        'the fast track names them.');
    }
    return { fast: trackName(track), name: switches[0].name, switches, stage };
  }

  // The heading of the part of ## Escalation with the evidence, and the title of the report
  // of a session that escalated.
  const whyHeading = (words = escalationWords()) =>
    `### Why the change is not for the ${words.fast}`;
  const escalationTitle = (words = escalationWords()) =>
    `# Build report: not a ${words.fast} change`;

  // chooseLine returns the first line of ## Escalation: what a member can pick, with one
  // Switch for each other track.
  function chooseLine(words = escalationWords()) {
    const picks = [...words.switches.map((one) =>
      `**Switch to ${one.name}** to start ${one.stage}`), '**Close** to end the work item'];
    return `Choose one: ${picks.slice(0, -1).join(', ')} or ${picks.at(-1)}, under ` +
      `${words.stage}; or **Run another round**, under the note, to make the change on the ` +
      `${words.fast} again.`;
  }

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

  // passes reports whether text and fix pass the check of a point, as check points runs it
  // with checks, { agents, rules }, and whether the check of the report takes text as a line.
  function passes(text, fix, checks, machine) {
    const run = new lib.Run(null);
    lib.pointCheck(run, { text, action: 'run_again', fix }, 1, new Set(), checks.agents,
      checks.rules);
    return !run.findings.length && !refused(text, machine);
  }

  // escalation returns why a session of the fast track goes to a member, or null with no
  // cause: { cause, text, fix, pushed, kind, area, why }. data is what gather returned, kind
  // the kind words of the proposal, and proof what lib.prove returned for the commits of the
  // session. The first cause that holds is the one: review, an open finding whose point
  // starts with outside(); area, a changed path in a sensitive area; check, a proof that could
  // not finish; kind, any other finding of the proof. text and fix are those of the one
  // point; kind and area are the results of those checks of the commits for the table of the
  // report: passed, failed or did not finish; pushed is true when qory pushed every commit of the work
  // item, which holds only while the proof finds nothing in the commits of the session; why
  // has the lines under the ### heading.
  // A finding of a review is no cause while answered(data) holds: the member asked for
  // another try with a note. While the newest pass is running, its agent has not run, so
  // the proof of the commits is no cause yet: the session asks before it starts the agent.
  // checks is { agents, rules } for the check of a point: the text of the point of a review
  // has the words of the finding only when the point then passes that check and the check of
  // the report.
  // shortcut: the fix of a review says that the first stage of the other track writes a spec,
  // which holds for the process of this module. Take the sentence from the description of
  // that stage when a process has another first stage.
  function escalation(data, kind, proof, checks) {
    const words = escalationWords();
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
    const UNFINISHED = 'did not finish';
    const result = (passed) => (passed ? 'passed' : 'failed');
    const base = { pushed: !failed.length,
      kind: stopped.length ? UNFINISHED : result(failed.length <= areas.length),
      area: areas.length ? 'failed' : stopped.length && !proof.areas ? UNFINISHED : 'passed' };
    const build = `Pick Switch to ${words.name} to build this change on the ${words.name} track`;
    if (review.length) {
      const clause = plainText(review[0].point.slice(outside().length)).replace(/[.!?]+$/, '');
      const start = 'The review shows that the change can alter what the product does';
      const full = `${start}: ${clause}.`;
      const fix = `Pick Switch to ${words.name} so that ${words.switches[0].stage} writes a ` +
        `spec first: the ${words.fast} is only for changes that keep what the product does.`;
      return { ...base, cause: 'review', fix,
        text: clause && passes(full, fix, checks, data.machine) ? full : `${start}.`,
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
    if (areas.length) {
      return { ...base, cause: 'area', why,
        text: `The change touches ${areas[0]}, a sensitive area: the ${words.fast} changes ` +
          'no file in a sensitive area.',
        fix: `${build}, because a change to a sensitive area needs that track.` };
    }
    if (stopped.length) {
      return { ...base, cause: 'check', why,
        text: `The check of the change could not finish: ${stopped[0]}.`,
        fix: `Run another round to check the change again, or pick Switch to ${words.name} ` +
          `to build this change on the ${words.name} track.` };
    }
    const one = failed.length === 1;
    return { ...base, cause: 'kind', why,
      text: `The change is not ${kind}: ${failed.length} of its changes ${one ? 'is' : 'are'} ` +
        `of another kind, listed under '${whyHeading(words).replace(/^#+ /, '')}' in the ` +
        'build report.',
      fix: `${build}, because the ${words.fast} is only for ${kind}.` };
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

  return { BUILD_REPORT_FILE: FILE, NOT_SENT, answered, chooseLine, escalation,
    escalationTitle,
    gatherReport: gather, leftOut, newOutside, picturedPages, readLedger, readRecords, renderFast,
    renderReport: render,
    repliesText, splitReport: split, whyHeading };
};
