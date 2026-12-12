// The check of the type proposal: proposal.md, sources.json, targets.json and the wireframes,
// as writing-proposals lists their rules.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { readQory } = require('../lib/repository-settings.cjs');

module.exports = (lib) => {
  const {
    address, appAddress, areaOf, BadQuestions, blank, brief, characters, commandsTable,
    bareId, DESTINATION_ID,
    factoryExtensions, filesCell, folderLines, lastingFolders, oneFolder, trackFiles,
    trackFolders,
    cells, firstFilled, folderRef, headingLevel, headings, INLINE, isObject, isRow, jsonKind,
    lexists, lines, markdownText, Missing, parseJson, paths, personRun, pictures, plainRef,
    plural, points, quote, readFile,
    REPORT_FILE, results, same, sections, sentences, sha256, short, table, topSections,
    TRACK_LISTS, trackHead, trackLine, trackLists, trackName, trackRecordOf, withoutCode,
    words,
  } = lib;

  // The words of a proposal whose last full stop ends no sentence, and those whose full stop
  // ends one only before a capital letter, as in "Support opens at 8 a.m. The ...".
  const PROPOSAL_ABBREVIATIONS = new Set(['e.g', 'i.e', 'vs']);

  const PROPOSAL_UNLESS_CAPITAL = new Set(['a.m', 'p.m', 'etc', 'approx']);

  // How a proposal counts its sentences.
  const SENTENCES = {
    abbreviations: PROPOSAL_ABBREVIATIONS, unlessCapital: PROPOSAL_UNLESS_CAPITAL,
  };

  const PROPOSAL_SECTIONS = ['Summary', 'Background', 'Proposed solution', 'Track', 'Sources'];

  // The sections of a proposal on the fast track: the table of the commands that the run
  // reads from the approved proposal (lib/plan.cjs) comes after ## Track.
  const FAST_SECTIONS = ['Summary', 'Background', 'Proposed solution', 'Track', 'Commands',
    'Sources'];

  // The kinds of ## Commands: each of REQUIRED_KINDS has a row, and serve, the command that
  // starts the app for the pictures of the changed pages, may have one.
  const REQUIRED_KINDS = ['lint', 'build', 'full'];
  // The title of the commands of a folder of the run other than the working folder, after
  // ## Commands, as a build plan has it: the form of a name of lib/plan.cjs (filesCell).
  const FOLDER_TITLE = /^Commands in ([a-z0-9]+(?:-[a-z0-9]+)*)$/;
  const COMMAND_KINDS = [...REQUIRED_KINDS, 'serve'];

  const WIREFRAME = /^[a-z0-9-]+\.svg$/;

  // The most targets of targets.json, and the most characters of the why of one target.
  const MAX_TARGETS = 20;

  const WHY = 500;

  // The most files of a proposal version, as
  // checking-proposals (SKILL.md:76-79: "has at most 10 files and 5 MiB in total") lists. Each
  // file has at most the 256 KB that checkFiles of core allows, so 10 files stay below 5 MiB,
  // and sources.json below 1 MiB.
  const MAX_FILES = 10;

  // The members of an entry of sources.json, each with the most characters of its text, as
  // checking-proposals (SKILL.md:30-47: "Each entry has these members, and no other") lists
  // them. kind, ref and why are required. A kind is open: any word of this form.
  const SOURCE_MEMBERS = new Map([['kind', 32], ['ref', 2048], ['container', 200],
    ['locator', 500], ['why', WHY]]);

  const REQUIRED_MEMBERS = ['kind', 'ref', 'why'];

  // The sections of proposal.md whose lines the check of ids reads.
  const PROSE = ['Summary', 'Background', 'Proposed solution'];

  const SOURCE_KIND = /^[a-z][a-z0-9-]{0,31}$/;

  // The agent whose reports name the places of a fast track under "Facts:".
  const EXPLORER = 'code-explorer';

  // The most characters of the reason of the fast track, which the run sends as
  // --track-reason: qory run verdict counts its Unicode characters and refuses more than 300
  // (qory 19e738e7, cmd/artifact.go:982 and :996-1004, verdictformat.MaxReason).
  const TRACK_REASON = 300;

  // The line that opens each part of ## Proposed solution when the proposal has targets.json.
  const DESTINATION_LINE = /^Destination: `([^`]*)`$/;

  // serveAddress finds, in ## Commands with a serve command, no line "App address: <url>",
  // one whose value is no http or https URL, or one whose host breaks the host rule of
  // lib/plan.cjs: film pages opens the changed pages under that address.
  function serveAddress(run, part) {
    run.did('app address');
    const { value, url, badHost } = appAddress(part.lines);
    const section = `## ${part.title}`;
    // find is run.find, with a long first line cut as folderLines cuts it.
    const find = (text) => run.find(part.title === 'Commands' ? text
      : folderLines(text, section));
    if (value === null) {
      find(`Add the line "App address: <url>" under the table of ${section} of ` +
        'proposal.md.\nThe pictures of the changed pages open the app there. Write an http ' +
        'address in backticks: `http://localhost:3000/`.');
    } else if (badHost) {
      find(`Set the App address host in ${section} of proposal.md to letters, digits, . ` +
        'and -.\nThe host starts and ends with a letter or digit and has no .., or is an IPv6 ' +
        `address in brackets. The value is ${short(value, 80)}.`);
    } else if (!url) {
      find(`Set the App address in ${section} of proposal.md to an http or https URL.` +
        `\nThe value is ${short(value, 80)}.`);
    }
  }

  // commandsPart checks the table of part, ## Commands or ## Commands in <name>, with
  // commandsTable of lib/build.cjs, and its App address with a serve row. folder is the folder
  // of the checkout whose files count, as commandsTable takes it.
  function commandsPart(run, part, folder = '.') {
    const found = commandsTable(run, part, { file: 'proposal.md', kinds: COMMAND_KINDS,
      required: REQUIRED_KINDS, folder, noSuite: 'Choose the Standard track: the repository ' +
        'has no full test suite, and its build plan adds one.' });
    if (found && found.given.has('serve')) serveAddress(run, part);
  }

  // folderCommands checks parts, the sections ## Commands in <name> of a proposal on the fast
  // track, as the check of build-plan checks those of a build plan: in a run, each folder of
  // the run whose name a changed file of ## Track has (trackFolders) has its section, and no
  // other folder has one. Outside a run, or with inputs that cannot be read, it checks only
  // the table of each section, because a name may then be of a further repository.
  function folderCommands(run, parts, fast) {
    const lasting = runFolders(run.context);
    const names = lasting ? trackFolders(fast.change, lasting) : null;
    const titled = new Map(parts.map((part) => [FOLDER_TITLE.exec(part.title)[1], part]));
    for (const name of names || []) {
      if (titled.has(name)) continue;
      run.find(`Add ## Commands in ${brief(name, 56)} to proposal.md.\n## Track changes files ` +
        'in that folder, and the run checks each folder with the commands of its section.');
    }
    for (const [name, part] of titled) {
      if (names && !names.includes(name)) {
        run.find(`Remove ## Commands in ${brief(name, 56)} from proposal.md.\n## Track changes ` +
          'no file in that folder.');
        continue;
      }
      commandsPart(run, part, lasting ? lasting.get(name) || null : null);
    }
  }

  // trackForm checks the form of ## Track that
  // writing-proposals (SKILL.md:287: "a full stop right after it") lists, and returns
  // the fast track as { kind, change, lines, lists }, or null for another track, a missing
  // section or a form it refuses. lists is what trackLists returns for the check: the track
  // id, the kinds of the fast track and the sensitive areas of short-path.json in this
  // skill's folder, as
  // writing-proposals (SKILL.md:230: "whole change is of one of the kinds")
  // and checking-proposals list them, each area with the patterns of its files, as the
  // repository changes them. The form: the line "<Name> track." alone for a track that takes
  // no kind, or, for the track of short-path.json, the line "<Name>: <kind>. <exact
  // change>" and the line "Reason: <why>". The id is the name in lower case with a hyphen
  // for each space, such as fast-track for "Fast track". Only that track uses the lists;
  // proposal reads and checks the extensions for every track. As for the line "No public
  // page and no file." under ## Sources, a line may have spaces around it and blank lines
  // around it. Whether the change fits its kind, touches no sensitive area and keeps what
  // the product does, as the reason states, is for the reviewer to judge.
  function trackForm(run, list) {
    run.did('## Track');
    const part = sections(list, 2).slice(1).find((one) => one.title === 'Track');
    if (!part) return null;
    // The lines of a code block are no line of ## Track, as trackLine reads them.
    const body = part.lines.filter((line) => !blank(line) && !line.fenced);
    const first = body.length ? body[0].text.trim() : '';
    const named = trackHead(first);
    if (!named) {
      run.find('Start ## Track of proposal.md with "Standard track." or "Fast track: <kind>. ' +
        '<change>".');
      return null;
    }
    const { id, rest } = named;
    const fast = trackName(TRACK_LISTS.track);
    if (id !== TRACK_LISTS.track) {
      if (rest !== '.') {
        run.find('Write the name of the track alone, such as "Standard track.", under ## Track ' +
          `of proposal.md.\nOnly "${fast}" takes a kind and a change. The line is ` +
          `${quote(first)}.`);
      } else if (body.length > 1) {
        run.find('Remove each line after the first from ## Track of proposal.md.\n' +
          `${quote(first)} takes no other line. Line 2 is ${quote(body[1].text)}.`);
      }
      return null;
    }
    // The second line, "Reason: " and why the change keeps what the product does.
    const reason = body.slice(1);
    const reasoned = reason.length === 1 && !reason[0].fenced &&
      /^Reason: \S/.test(reason[0].text.trim());
    if (!reasoned) {
      const has = reason.length > 1 ? `${reason.length} lines after the first`
        : reason.length ? 'no "Reason: " on line 2' : 'no line 2';
      run.find(`End ## Track of proposal.md with one line "Reason: <why>": it has ${has}.`);
    } else {
      // The text after "Reason: ", as the run passes it.
      const size = [...reason[0].text.trim().slice('Reason: '.length)].length;
      if (size > TRACK_REASON) {
        run.find(`Shorten the reason under ## Track of proposal.md to at most ${TRACK_REASON} ` +
          'characters.\nThe run sends it as --track-reason, which qory run verdict takes with ' +
          `at most ${TRACK_REASON} characters. The reason has ${size}.`);
      }
    }
    const lists = trackLists(run.context);
    const kinds = lists.kinds.map((kind) => `"${kind}"`).join(', ') || 'none';
    const form = /^: ([^ .][^.]*[^ .]|[^ .])\. (\S.*)$/.exec(rest);
    if (!/^: \S/.test(rest) || /^: [^.]*$/.test(rest)) {
      run.find(`Write ## Track as "${fast}: <kind>. <exact change>" in proposal.md.\n` +
        `The line has no kind and change after "${fast}:". The kinds: ${kinds}.`);
      return null;
    }
    if (!form) {
      run.find(`Write ## Track as "${fast}: <kind>. <exact change>" in proposal.md.\n` +
        `The line is ${quote(first)}: write one space after the colon, a full stop right ` +
        'after the kind and one space after it.');
      return null;
    }
    const kind = form[1];
    if (lists.removedKinds.includes(kind)) {
      run.find('Write "Standard track." in proposal.md: qory.yaml removes the kind of the ' +
        `fast track.\nThe kind is ${quote(kind)}.`);
      return null;
    }
    if (!lists.kinds.includes(kind)) {
      run.find(`Name a kind of the list after "${fast}: " under ## Track of proposal.md.\n` +
        `${quote(kind)} is none of them. The kinds: ${kinds}.`);
      return null;
    }
    if (!reasoned) return null;
    return { kind, change: form[2], lines: [first, reason[0].text.trim()], lists };
  }

  // trackReview returns the record of the track in the newest report of proposal-reviewer
  // under .reports/ of the artifact folder, or { file, error } when the fast track has no
  // review to rest on:
  // the newest report did not pass the report check with its text as it is now, as results.json
  // records it, or it has no record. A push reads no report, so it returns null. In a session,
  // before the first review, no report and no result of proposal-reviewer exist, and it returns
  // null too, because the check before that review runs on the fast track that the review then
  // reads. end --offline reads no results.json: it takes the newest report as it is, and runs
  // the report check on it apart from this.
  function trackReview(context) {
    if (context.mode !== 'check') return null;
    const dir = path.join(context.root, '.reports');
    let newest = null;
    for (const name of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      const match = REPORT_FILE.exec(name);
      if (match && match[1] === 'proposal-reviewer' &&
        (!newest || newest.number < Number(match[2]))) {
        newest = { number: Number(match[2]), name };
      }
    }
    const checked = context.offline ? [] : results(context.root)
      .filter((one) => one.agent === 'proposal-reviewer');
    if (!newest) {
      return context.offline || checked.length ?
        { file: 'proposal-reviewer-<n>.md', error: 'does not exist' } : null;
    }
    const text = readFile(path.join(dir, newest.name), newest.name);
    if (!context.offline) {
      const entry = checked.findLast((one) => one.file === newest.name);
      if (!entry || !entry.passed || entry.sha256 !== sha256(text)) {
        return { file: newest.name, error: 'has no passed report check of its text' };
      }
    }
    const found = trackRecordOf(text);
    return found.error ? { file: newest.name, error: 'has no record of the track' } :
      { file: newest.name, ...found };
  }

  // explorerPlaces returns the places of the fast track, which
  // writing-proposals (SKILL.md:275: "refuses the fast track with a changed file that no line")
  // lists: the set of each file that a line under "Facts:" of a report of the code explorer
  // under .reports/ of the artifact folder names, by placeKey. A report counts only when its
  // report check passed on its text as it is now, as results.json records it; end --offline
  // reads no results.json and takes each report. A later start of the code explorer, such as
  // one with more destinations, keeps the places of an earlier one. A push reads no report, and
  // with no such report it returns null: the check then skips the places. isFurther tells a
  // further repository by its path (furtherOf).
  function explorerPlaces(context, isFurther) {
    if (context.mode !== 'check') return null;
    const dir = path.join(context.root, '.reports');
    const names = (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
      .filter((name) => (REPORT_FILE.exec(name) || [])[1] === EXPLORER);
    const checked = context.offline ? [] : results(context.root)
      .filter((one) => one.agent === EXPLORER);
    let places = null;
    for (const name of names) {
      const text = readFile(path.join(dir, name), name);
      const entry = checked.findLast((one) => one.file === name);
      if (context.offline || (entry && entry.passed && entry.sha256 === sha256(text))) {
        places = new Set([...places || [], ...factPlaces(text, isFurther)]);
      }
    }
    return places;
  }

  // factPlaces returns the key of each file that a line under "Facts:" of a report of the code
  // explorer names, as exploring-code writes a fact: "- <path>:<line>: <fact>", where a file of
  // a destination is "<id>: <path>" and a file of a further repository is under
  // .qory/repositories/<repository>/, where isFurther tells a further repository. Backticks
  // around the path are read as none. The list ends at the first line that is no item and not
  // indented.
  function factPlaces(text, isFurther) {
    const out = new Set();
    let inFacts = false;
    for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
      if (/^Facts:\s*$/.test(line)) {
        inFacts = true;
        continue;
      }
      if (!inFacts || !line.trim()) continue;
      if (!/^\s*[-*] /.test(line)) {
        if (!/^\s/.test(line)) inFacts = false;
        continue;
      }
      const item = line.replace(/^\s*[-*] +/, '').replace(/`/g, '');
      const found = /^(?:([A-Za-z0-9][\w.-]*): )?(\S+?):(?:\d|\s)/.exec(item);
      if (found) out.add(placeKey(found[1], found[2], isFurther));
    }
    return out;
  }

  // placeKey returns the key of a file in a place of a repository: "<container>: <path>", or
  // the path alone for a file of the target, with the path as plainRef reads it. A path under
  // .qory/repositories/<repository>/, where isFurther tells a further repository, is the file
  // <path> of the container <repository>, the path of the repository at its host, such as
  // example-org/web, as qory clones it (qory docs/run.md, "under
  // `.qory/repositories/<path>`"). Such a path of no further repository is a path of no
  // container.
  function placeKey(container, ref, isFurther) {
    if (container) return `${container}: ${plainRef(ref)}`;
    const plain = plainRef(ref);
    const parts = plain.startsWith(`${FURTHER}/`) ? plain.slice(FURTHER.length + 1).split('/')
      : [];
    for (let at = 1; at < parts.length; at += 1) {
      const repository = parts.slice(0, at).join('/');
      if (isFurther(repository)) {
        return `${repository}: ${plainRef(parts.slice(at).join('/'))}`;
      }
    }
    return plain;
  }

  // FURTHER is the folder of the clones of the further repositories in the working folder.
  const FURTHER = '.qory/repositories';

  // furtherRepository reports whether top, the working folder, or null, has the clone of a
  // further repository at .qory/repositories/<repository>: a folder with .git. qory clones
  // each one at its path, and no further repository lies inside another.
  function furtherRepository(top, repository) {
    const parts = repository.split('/');
    return Boolean(top) && parts.every((part) => /^[A-Za-z0-9._-]+$/.test(part) &&
      part !== '.' && part !== '..') &&
      fs.existsSync(path.join(top, FURTHER, ...parts, '.git'));
  }

  // topOf returns the working folder of context: where the check runs, as runQory reads it.
  const topOf = (context) => context.workingFolder || process.cwd();

  // furtherOf returns a function that reports whether a path is that of a further repository
  // of the run of context: one with a clone in the working folder (furtherRepository), or in
  // end --offline, which reads no working folder, one that the run names: a container of
  // named, the containers of sources.json, or an entry of QORY_RUN_REPOSITORIES after its
  // first, the run's repository.
  function furtherOf(context, named) {
    if (!context.offline) {
      const top = topOf(context);
      return (repository) => furtherRepository(top, repository);
    }
    const listed = String((context.env || {}).QORY_RUN_REPOSITORIES || '').split(',')
      .map((one) => one.trim()).filter(Boolean).slice(1);
    const names = new Set([...named, ...listed]);
    return (repository) => names.has(repository);
  }

  // sourceItems returns the pages and files under the first ## Sources heading of a proposal:
  // the text of each line that sourceLines reads as the first line of a top item, mapped to
  // whether the item is a Markdown link, whose address is the text. A later line of an item, a
  // nested item included, a line in a code block and a break such as * * * list no source.
  function sourceItems(text) {
    const [part = []] = sourceLines(lines(text));
    const out = new Map();
    for (const line of part) {
      if (line.kind !== 'item') continue;
      const item = untab(line.text).replace(/^ *[-*+]/, '').trim();
      if (!item) continue;
      INLINE.lastIndex = 0;
      const link = INLINE.exec(item);
      const linked = Boolean(link && !link[1]);
      const key = linked ? link[4] : item.replace(/`/g, '').trim();
      out.set(key, out.get(key) || linked);
    }
    return out;
  }

  const NO_SOURCE = 'No public page and no file.';

  const BREAK = /^ {0,3}([-*_])( *\1){2,} *$/;

  // untab replaces each tab with the spaces up to the next column that is a multiple of 4.
  function untab(text) {
    let out = '';
    for (const char of text) out += char === '\t' ? ' '.repeat(4 - (out.length % 4)) : char;
    return out;
  }

  // sourceLines returns each ## Sources section of list, the lines of lines(), as its lines, each
  // with its line number and its kind: `none` for the line NO_SOURCE alone in its section, `item`
  // for the first line of a list item that starts with -, * or +, which sourceItems reads, `more`
  // for a later line of an item, `blank`, or `wrong`. A line after an item is part of the item
  // when it is indented to the item's text, as CommonMark reads a list item, a nested item
  // included. An unindented line is not, though CommonMark reads a paragraph line after an item
  // as part of it. A code block is no list item. The section ends at the next heading of any
  // level. sourceForm and proposalLimits both read the sections this way.
  function sourceLines(list) {
    const parts = [];
    list.forEach((line, index) => {
      const level = line.fenced ? 0 : headingLevel(line.text);
      const title = line.text.replace(/^ {0,3}#{2}\s*/, '').trim().toLowerCase();
      if (level === 2 && title === 'sources') {
        parts.push([]);
      } else if (level > 0) {
        parts.push(null);
      } else if (parts.length && parts[parts.length - 1]) {
        parts[parts.length - 1].push({ ...line, number: index + 1 });
      }
    });
    const out = parts.filter(Boolean);
    for (const part of out) {
      const filled = part.filter((line) => !blank(line));
      if (filled.length === 1 && !filled[0].fenced && filled[0].text.trim() === NO_SOURCE) {
        for (const line of part) line.kind = blank(line) ? 'blank' : 'none';
        continue;
      }
      // column is the column of the text of the open top item, or -1 when no item is open. empty
      // is true while that item has no text: a blank line then ends it, as CommonMark reads an
      // item that starts with a blank line (spec example 280).
      let column = -1;
      let empty = false;
      for (const line of part) {
        const text = untab(line.text);
        const indent = text.length - text.trimStart().length;
        const item = /^( {0,3})[-*+](?:( +)\S|\s*$)/.exec(text);
        if (blank(line)) {
          line.kind = 'blank';
          if (empty) column = -1;
          empty = false;
        } else if (line.fenced || BREAK.test(text)) {
          line.kind = 'wrong';
        } else if (column >= 0 && indent >= column) {
          line.kind = 'more';
          empty = false;
        } else if (item) {
          line.kind = 'item';
          const gap = item[2] ? item[2].length : 1;
          column = indent + 1 + (gap > 4 ? 1 : gap);
          empty = !item[2];
        } else {
          line.kind = 'wrong';
        }
      }
    }
    return out;
  }

  // sourceForm checks that each ## Sources section of a proposal has only blank lines and list
  // items, or only the line NO_SOURCE, as sourceLines reads them:
  // writing-proposals (SKILL.md:394-397: "write only this line under the heading") states it.
  // A section with only blank lines has neither: that is a finding only with written, in a
  // check, since a push may be a version that a person uploads.
  function sourceForm(run, list, written) {
    for (const part of sourceLines(list)) {
      const wrong = part.find((line) => line.kind === 'wrong');
      if (wrong) {
        run.find(`Write ## Sources of proposal.md as "- " items, or only "${NO_SOURCE}".\nLine ` +
          `${wrong.number} is ${quote(wrong.text)}.`);
      } else if (written && part.every((line) => line.kind === 'blank')) {
        run.find(`Write ## Sources of proposal.md as "- " items, or only "${NO_SOURCE}".\n` +
          '## Sources has no line.');
      }
    }
  }

  // An After cell of a Today/After table that states no change, trimmed of punctuation, case
  // and a leading "the": one of these, or a cell that starts with "unchanged" or "same as".
  const NO_CHANGE = new Set(['unchanged', 'same', 'no change', 'as today', 'same as today']);

  const NO_CHANGE_START = /^(unchanged|same as)(?![\p{L}\p{N}])/u;

  // noChange reports whether an After cell states no change.
  function noChange(cell) {
    const text = cell.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim()
      .replace(/^the /, '');
    return NO_CHANGE.has(text) || NO_CHANGE_START.test(text);
  }

  const ALTERNATIVE_COLUMNS = ['Alternative', 'Why not'];

  // proposalText returns the text of the lines of lines() whose words count toward a limit of
  // a proposal: every line but those of a Mermaid block and the fence lines of a code block.
  function proposalText(list) {
    return list
      .filter((line) => !line.fenced || (line.info !== 'mermaid' && !line.edge))
      .map((line) => line.text)
      .join('\n');
  }

  // proposalWords counts the words of the lines of lines(), as
  // writing-proposals (SKILL.md:145-149: "Count every word except those of Mermaid blocks") counts
  // them: tables, code blocks and headings count. words() drops each image, so the link of a
  // wireframe counts no word.
  const proposalWords = (list) => words(proposalText(list));

  // tablesOf returns each table of list, the lines of lines() with their numbers, with the
  // number of its first line.
  function tablesOf(list) {
    const out = [];
    for (let index = 0; index < list.length; index += 1) {
      if (!isRow(list[index])) continue;
      const found = table(list, index, true);
      out.push({ ...found, number: list[index].number });
      index = found.end - 1;
    }
    return out;
  }

  // decidedReasons returns the reason of each decided question that check reads:
  // questions.json at the top of the artifact folder, else the newest version, as
  // Context.questions reads them, and whether this run decided that question: the newest
  // version has no decision for it. A push reads none: qory runs the push of a proposal in a
  // folder with no questions, and the run pushes its questions after the proposal. A
  // questions.json that cannot be read adds no reason: the check of the questions reports it.
  function decidedReasons(context) {
    if (context.mode !== 'check') return [];
    let questions;
    try {
      questions = context.questions();
    } catch (error) {
      if (error instanceof BadQuestions ||
        (error instanceof Missing && fs.existsSync(path.join(context.root, 'questions.json')))) {
        return [];
      }
      throw error;
    }
    const newest = context.newest('questions', 'questions.json');
    const stored = new Set();
    if (newest) {
      for (const question of parseJson(newest.text, 'questions.json', 'questions').questions) {
        if (isObject(question) && 'decision' in question) stored.add(question.id);
      }
    }
    return questions
      .filter((question) => question.state === 'decided' && isObject(question.decision) &&
        typeof question.decision.reason === 'string')
      .map((question) => ({ text: question.decision.reason, now: !stored.has(question.id) }));
  }

  // proposalLimits checks the counts and tables of the limits that
  // writing-proposals (SKILL.md:15-18, 116-156: "checks script checks the counts and tables")
  // lists. source is the lines of lines().
  function proposalLimits(run, source) {
    run.did('limits');
    const list = source.map((line, index) => ({ ...line, number: index + 1 }));
    const folderTitle = folderTitles(run.context);
    const parts = sections(list, 2).slice(1);
    const part = (title) => parts.find((one) => one.title === title);
    // ## Sources counts toward no limit: its heading and its lines, as sourceLines reads them.
    // ## Commands counts toward none either: its heading and each line under it.
    const skipped = new Set(sourceLines(list).flat().map((line) => line.number));
    // So do the sections ## Commands in <name>.
    for (const one of parts.filter((each) => each.title === 'Commands' ||
      folderTitle(each.title))) {
      for (const line of one.lines) skipped.add(line.number);
    }
    for (const line of list) {
      const title = line.text.replace(/^ {0,3}#{2}\s*/, '').trim();
      if (!line.fenced && headingLevel(line.text) === 2 &&
        (['sources', 'commands'].includes(title.toLowerCase()) || folderTitle(title))) {
        skipped.add(line.number);
      }
    }
    const kept = list.filter((line) => !skipped.has(line.number));

    // writing-proposals (SKILL.md:123: "in 1 or 2 sentences of at most 40 words"): the summary,
    // up to the next heading of any level.
    const summaryPart = part('Summary');
    let text = '';
    if (summaryPart) {
      const end = summaryPart.lines
        .findIndex((line) => !line.fenced && headingLevel(line.text) > 0);
      text = proposalText(end < 0 ? summaryPart.lines : summaryPart.lines.slice(0, end));
    }
    const count = sentences(text, SENTENCES);
    if (count < 1 || count > 2) {
      run.find(`Write ## Summary of proposal.md in 1 or 2 sentences: it has ${count}.`);
    }
    if (words(text) > 40) {
      run.find(`Cut ## Summary of proposal.md to 40 words: it has ${words(text)}.`);
    }

    // writing-proposals (SKILL.md:126-127: "one paragraph of at most 40 words"): the first
    // paragraph of the background, then at most 100 words up to the next ## heading.
    const background = part('Background');
    if (background) {
      const first = firstFilled(background.lines);
      let end = first;
      while (end < background.lines.length && !blank(background.lines[end])) end += 1;
      const opening = proposalWords(background.lines.slice(first, end));
      const rest = proposalWords(background.lines.slice(end));
      if (opening > 40) {
        run.find(`Cut the first paragraph of ## Background in proposal.md to 40 words: it has ` +
          `${opening}.`);
      }
      if (rest > 100) {
        run.find(`Cut ## Background of proposal.md after its first paragraph to 100 words: it ` +
          `has ${rest}.`);
      }
    }

    const solution = part('Proposed solution');
    if (solution) {
      // writing-proposals (SKILL.md:128-131: "with the recommendation in 1 sentence"): before the
      // first part, 1 sentence of at most 30 words, then only a table of alternatives.
      const units = sections(solution.lines, 3);
      const intro = units[0].lines;
      const opening = proposalText(intro.filter((line) => !isRow(line)));
      const said = sentences(opening, SENTENCES);
      const where = 'the recommendation that opens ## Proposed solution of proposal.md';
      if (said === 0) {
        run.find('Open ## Proposed solution of proposal.md with the recommendation in 1 ' +
          'sentence of at most 30 words.\n## Proposed solution has no sentence before its first ' +
          'part.');
      } else if (said > 1) {
        run.find(`Write ${where} as 1 sentence.\nThe recommendation has ${said} sentences.`);
      }
      if (words(opening) > 30) run.find(`Cut ${where} to 30 words: it has ${words(opening)}.`);
      const start = firstFilled(intro);
      if (said > 0 && start < intro.length && isRow(intro[start])) {
        run.find('Put the recommendation before the table of alternatives in ## Proposed ' +
          'solution of proposal.md.');
      }
      for (const found of tablesOf(intro)) {
        if (!same(found.header, ALTERNATIVE_COLUMNS)) {
          run.find(`Give the table at line ${found.number} of proposal.md the columns ` +
            'Alternative and Why not.\nFor a table of another kind, move the table into a ### ' +
            'part. Before its first part, ## Proposed solution has only the recommendation and a ' +
            'table of alternatives.');
        } else if (found.rows.length > 3) {
          run.find(`Cut the table of alternatives at line ${found.number} of proposal.md to 3 ` +
            `rows: it has ${found.rows.length}.`);
        } else if (found.rows.length === 0) {
          run.find(`Remove the table of alternatives at line ${found.number} of proposal.md.\n` +
            'The table has no row. With no alternative weighed, write no table.');
        }
      }
      // writing-proposals (SKILL.md:132-134: "Each part has at most 120 words"): a part from its
      // ### heading to the next ### or ## heading.
      for (const unit of units.slice(1)) {
        const size = words(unit.title) + proposalWords(unit.lines);
        if (size > 120) {
          run.find(`Cut the part ${quote(brief(unit.title))} of proposal.md to 120 words.\n` +
            `The part ${quote(unit.title)} has ${size} words.`);
        }
      }
    }

    // writing-proposals (SKILL.md:145-150: "The whole proposal has at most 450 words"): every
    // word but ## Sources, plus the reason of each decided question. Only the reason of a
    // question that this run decided can change: keptQuestion keeps each stored decision.
    const own = proposalWords(kept);
    const reasons = decidedReasons(run.context);
    const added = reasons.reduce((sum, reason) => sum + words(reason.text), 0);
    if (own + added > 450 && added > 0) {
      const one = reasons.length === 1;
      const or = reasons.some((reason) => reason.now)
        ? ', or shorten a reason of a question that this run decided'
        : '';
      run.find(`Cut proposal.md to ${Math.max(0, 450 - added)} words${or}.\nproposal.md has ` +
        `${own}, and the ${one ? 'reason' : 'reasons'} of ` +
        `${plural(reasons.length, 'decided question')} ${one ? 'has' : 'have'} ${added}.`);
    } else if (own > 450) {
      run.find(`Cut proposal.md to 450 words: it has ${own}.`);
    }

    // writing-proposals (SKILL.md:136-144: "A Today/After table has 2 to 6 rows"): the rows of
    // a Today/After table and the words of each cell, outside ## Sources.
    for (const found of tablesOf(kept)) {
      const at = `line ${found.number} of proposal.md`;
      const whyNot = found.header.indexOf('Why not');
      for (const row of [found.header, ...found.rows]) {
        row.forEach((cell, column) => {
          const most = column === whyNot ? 15 : 12;
          const size = words(cell);
          if (size > most) {
            run.find(`Cut the cell ${quote(brief(cell, 24))} of the table at ${at} to ${most} ` +
              `words.\nThe cell ${quote(cell)} has ${size} words.`);
          }
        });
      }
      const today = found.header.indexOf('Today');
      const after = found.header.indexOf('After');
      if (today < 0 || after < 0) continue;
      if (found.rows.length < 2 || found.rows.length > 6) {
        run.find(`Give the Today/After table at ${at} 2 to 6 rows.\nThe table has ` +
          `${plural(found.rows.length, 'row')}. Write a single change as one sentence.`);
      }
      // The rows are the last lines of the table, up to the index found.end of kept.
      const rowsFrom = found.end - found.rows.length;
      found.rows.forEach((row, place) => {
        const was = (row[today] || '').trim().toLowerCase();
        const now = (row[after] || '').trim().toLowerCase();
        const which = `the row at line ${kept[rowsFrom + place].number} of proposal.md`;
        const shown = `The row is ${quote(row.join(' | '))}.`;
        if (noChange(row[after] || '')) {
          run.find(`Remove ${which}, or state its change.\n${shown}\nThe After cell ` +
            `${quote(row[after])} of the row states no change.`);
        } else if (was === now) {
          run.find(`Remove ${which}.\n${shown}\nThe Today and After cells of the row are the ` +
            'same.');
        }
      });
    }

  }

  // itemIds finds each line of the summary, the background and the proposed solution of
  // proposal.md, outside a fenced code block, with an id of an item, such as ac-3 or q4, and
  // no words in quotes beside it, as bareId reads it, as
  // artifact-text (SKILL.md:38-41: "or an id such as `q4` or `c2`") lists. A code block may
  // hold existing text of the target. Field names and commands in prose are the reviewer's.
  function itemIds(run, list) {
    run.did('ids');
    const numbered = list.map((line, index) => ({ ...line, number: index + 1 }));
    for (const part of sections(numbered, 2).filter((one) => PROSE.includes(one.title))) {
      for (const line of part.lines.filter((one) => !one.fenced)) {
        const id = bareId(line.text, { prefixes: lib.itemIds });
        if (id) {
          run.find(`Remove the id ${brief(id, 24)} from line ${line.number} of proposal.md.\n` +
            'A member reads the line: write in words what the id stands for.');
        }
      }
    }
  }

  // inParts finds each picture and each code block of proposal.md that is under no ### part of
  // ## Proposed solution, as
  // writing-proposals (SKILL.md:444-445, 456-457: "after the picture of its part") lists: in
  // another section, or above the first part. A picture is an image, a Mermaid block or a
  // table with the columns Today and After, as pictures of lib/markdown.cjs reads them, and
  // any other code block counts as a code block. ## Sources has its own finding for a code
  // block and a table, so only its images count. One finding per section.
  function inParts(run, list) {
    const numbered = list.map((line, index) => ({ ...line, number: index + 1 }));
    for (const part of sections(numbered, 2)) {
      const solution = part.title === 'Proposed solution';
      const outside = solution ? sections(part.lines, 3)[0].lines : part.lines;
      const found = outside.map((line, index) => {
        if (line.fenced) {
          if (line.edge !== 'open' || part.title === 'Sources') return null;
          return { line, what: line.info === 'mermaid' ? 'picture' : 'code block' };
        }
        if (isRow(line)) {
          const header = cells(line.text);
          const first = index === 0 || !isRow(outside[index - 1]);
          return first && part.title !== 'Sources' && header.includes('Today') &&
            header.includes('After') ? { line, what: 'picture' } : null;
        }
        return [...withoutCode(line.text).matchAll(INLINE)].some((match) => match[1] === '!')
          ? { line, what: 'picture' } : null;
      }).find(Boolean);
      if (!found) continue;
      run.find(`Put the ${found.what} at line ${found.line.number} of proposal.md under the ` +
        'heading of a part, or remove it.\nA part is a "###" heading under ## Proposed ' +
        `solution. Line ${found.line.number} is ` + (solution ? 'above the first part.'
        : part.title === null ? 'above the first section.'
          : `under ${short(`## ${part.title}`, 40)}.`));
    }
  }

  // atTop finds, in a check of a session, sources.json and each wireframe of files that is not
  // at the top of the artifact folder, as
  // writing-proposals (SKILL.md:477-478: "in the artifact folder, next to `proposal.md`")
  // lists. A push has no artifact folder: qory gives it the files of the version.
  function atTop(run, files) {
    if (run.context.mode !== 'check' || !run.context.root) return;
    for (const name of files.keys()) {
      if ((name !== 'sources.json' && !WIREFRAME.test(name)) ||
        lexists(path.join(run.context.root, name))) continue;
      run.find(`Put ${short(name, 36)} at the top of the artifact folder, next to ` +
        'proposal.md.\nThe file is in another folder.');
    }
  }

  function proposal(run, files) {
    // The proposal writer and the proposal reviewer have no shell to read the extensions, so
    // check prints the software-factory object that it used, on stderr, and the session
    // passes that line to them unchanged. Extensions that cannot be read, or that break
    // extensions.schema.json or the lists of short-path.json, stop check and push with exit 3
    // and the fix, whatever the track, and print no line; end gives the fix as a finding.
    const changes = factoryExtensions(run.context);
    trackLists(run.context);
    if (run.context.mode === 'check') {
      const set = run.context.extensions()['software-factory'] !== undefined;
      run.tell(`Extensions: ${set ? JSON.stringify(changes) : 'none'}`);
    }
    // A file that checkFiles refused, by its name or its size, has its own finding.
    if (files.size > MAX_FILES) {
      run.find(`Give the proposal at most ${MAX_FILES} files: it has ${files.size}.\nThey are ` +
        'proposal.md, sources.json, targets.json and the wireframes.');
    }
    const md = files.get('proposal.md');
    if (!md) {
      run.find('Add proposal.md to the files: a proposal version has exactly one.');
      return;
    }
    const list = lines(md);
    // writing-proposals (SKILL.md:49-50: "Markdown with five sections, in this order"): these
    // five sections, in order, and no other; on the fast track six, with ## Commands.
    run.did('sections');
    const parts = topSections(run, 'proposal.md', list);
    const titles = parts.map((part) => part.title);
    const track = trackLine(md);
    // On the fast track, a section ## Commands in <name> follows ## Commands, each once.
    const folderTitle = folderTitles(run.context);
    const named = [...new Set(titles.filter(folderTitle))];
    const wanted = track && track.id === TRACK_LISTS.track
      ? [...FAST_SECTIONS.slice(0, -1), ...named, ...FAST_SECTIONS.slice(-1)] : PROPOSAL_SECTIONS;
    if (!same(titles, wanted)) {
      run.find(`Give proposal.md the ${wanted.length} sections of its type, in their ` +
        `order.\nThey are ${headings(wanted)}.\nproposal.md has ${headings(titles)}.`);
    }
    const commands = wanted !== PROPOSAL_SECTIONS &&
      parts.find((part) => part.title === 'Commands');
    if (commands) commandsPart(run, commands);
    const fast = trackForm(run, list);
    if (fast) folderCommands(run, parts.filter((part) => folderTitle(part.title)), fast);
    proposalLimits(run, list);
    points(run, 'proposal.md', list, 'Proposed solution');
    // The rules for how an agent writes a proposal run only in a check, of a session or at the
    // end of a run: a push may be a version that a person uploads, and such a rule never
    // refuses it. The rules of the stored version, such as its sections, its limits, its
    // links and the members of sources.json, run in both.
    const written = run.context.mode === 'check';
    if (written) itemIds(run, list);
    // writing-proposals (SKILL.md:478-480: "Link it from the proposed solution by its file name"):
    // an image links a wireframe of the same version by its file name.
    // artifact-text (SKILL.md:36-37: "The one exception is a file of the same artifact version")
    // allows that one exception.
    const images = (addr) => WIREFRAME.test(addr) && files.has(addr);
    // writing-proposals (SKILL.md:417-420: "Then the part goes on with its picture"): the picture
    // comes right under the line Destination: of a part that has one. A part with a single
    // change has its sentence in place of a picture.
    if (written) {
      pictures(run, 'proposal.md', list, 'Proposed solution',
        { images, opening: (text) => text.startsWith('Destination:') });
      inParts(run, list);
    }
    atTop(run, files);
    markdownText(run, 'proposal.md', md, { images });
    for (const [name, text] of files) {
      if (name.endsWith('.svg')) characters(run, name, null, text);
    }
    // writing-proposals (SKILL.md:379-384: "List every public page and every file"):
    // sources.json and ## Sources list each page and file. That both list the same, and that no
    // file ref has .qory/repositories, a .. part or a machine path, only
    // checking-proposals (SKILL.md:48-52: "never contains `.qory/repositories`") states.
    run.did('sources');
    sourceForm(run, list, written);
    const json = files.get('sources.json');
    // writing-proposals (SKILL.md:26-28: "`sources.json` next to it"): the draft of a session
    // has the file, also with no source. A push may be a person's version, which has none.
    if (json === undefined && run.context.mode === 'check' && !run.context.offline) {
      run.find('Add sources.json to the files of the proposal.\nA proposal with no source has ' +
        'it too, as {"sources": []}.');
    }
    const data = json === undefined ? { sources: [] } : parseJson(json, 'sources.json', 'sources');
    const entries = new Set();
    const fileEntries = new Map();
    const pages = new Set();
    data.sources.forEach((entry, place) => {
      const where = `source ${place + 1}`;
      if (!isObject(entry)) {
        run.find(`Write ${where} of sources.json as an object: it is ${jsonKind(entry)}.`);
        return;
      }
      sourceMembers(run, where, entry, written);
      for (const [key, value] of Object.entries(entry)) {
        if (typeof value === 'string') {
          characters(run, 'sources.json', `${key} of ${where}`, value, { oneLine: true });
        }
      }
      const ref = typeof entry.ref === 'string' ? entry.ref : '';
      if (entry.kind === 'page') {
        const why = address(ref);
        if (why) {
          run.find(`Fix the ref of ${where} in sources.json: ${why}.\nThe ref is ${quote(ref)}.`);
        }
        entries.add(ref);
        pages.add(ref);
      } else if (entry.kind === 'file') {
        paths(run, 'sources.json', `ref of ${where}`, ref);
        if (ref.replace(/\\/g, '/').split('/').includes('..')) {
          run.find(`Remove the .. part from the ref of ${where} in sources.json.\nThe ref is ` +
            `${quote(ref)}.`);
        }
        const item = typeof entry.container === 'string' ? `${entry.container}: ${ref}` : ref;
        unlistedContainer(run, where, entry.container);
        entries.add(item);
        fileEntries.set(item, { ref, container: typeof entry.container === 'string' ?
          entry.container : null });
      }
    });
    const listed = sourceItems(md);
    for (const item of listed.keys()) {
      if (!entries.has(item)) {
        run.find(`Add ${quote(brief(item, 28))} to sources.json, or remove it from ## Sources ` +
          `of proposal.md.\nThe item is ${quote(item)}.`);
      }
    }
    for (const item of entries) {
      if (!listed.has(item)) {
        run.find(`List ${quote(brief(item, 28))} under ## Sources of proposal.md, or remove it ` +
          `from sources.json.\nThe item is ${quote(item)}.`);
      }
    }
    // writing-proposals (SKILL.md:382: "a Markdown link on words that describe the page"): an
    // item of a page that is its bare address.
    for (const ref of written ? pages : []) {
      if (listed.get(ref) === false) {
        run.find('Write each page under ## Sources of proposal.md as a link on words that ' +
          `describe it.\nThe item is the bare address ${quote(ref)}.`);
      }
    }
    if (fast) fastTrack(run, fast, fileEntries);
    targetsCheck(run, files, list);
  }

  // targetsCheck checks targets.json and the destination line of each part, as
  // checking-proposals (SKILL.md:58-72: "A proposal of a run whose input file has") lists:
  // required with destinations in the inputs, and their ids only.
  function targetsCheck(run, files, list) {
    const listed = run.context.destinations();
    const json = files.get('targets.json');
    if (json === undefined && !listed?.length) return;
    run.did('targets');
    if (json === undefined) {
      run.find('Add targets.json to the proposal: the run has destinations.\nList in it each ' +
        'destination that a change of the proposal goes to.');
      return;
    }
    const data = parseJson(json, 'targets.json', 'targets');
    for (const key of Object.keys(data).filter((one) => one !== 'targets')) {
      run.find(`Remove the member ${quote(brief(key, 24))} from targets.json.\nIts one member ` +
        'is targets.');
    }
    const { targets } = data;
    if (targets.length < 1 || targets.length > MAX_TARGETS) {
      run.find(`Give targets.json 1 to ${MAX_TARGETS} targets: it has ${targets.length}.`);
    }
    const known = listed && new Set(listed.map((one) => one.id));
    const ids = new Set();
    targets.forEach((entry, place) => {
      const where = `target ${place + 1}`;
      if (!isObject(entry)) {
        run.find(`Write ${where} of targets.json as an object: it is ${jsonKind(entry)}.`);
        return;
      }
      for (const key of Object.keys(entry).filter((one) => !['id', 'why'].includes(one))) {
        run.find(`Remove the member ${quote(brief(key, 24))} from ${where} of targets.json.\n` +
          'A target has only id and why.');
      }
      const { id, why } = entry;
      if (typeof id !== 'string' || !DESTINATION_ID.test(id)) {
        run.find(`Write the id of ${where} in targets.json as tg_ and 16 characters.\nThe id is ` +
          `${typeof id === 'string' ? quote(id) : jsonKind(id)}.`);
      } else if (ids.has(id)) {
        run.find(`List each destination once in targets.json: ${id} is there more than once.`);
      } else if (known && !known.has(id)) {
        run.find(`Name only destinations of the inputs in targets.json: ${id} is none of them.`);
      }
      if (typeof id === 'string') ids.add(id);
      if (typeof why !== 'string' || !why.trim()) {
        run.find(`Write why ${where} of targets.json matters, in 1 to ${WHY} characters.`);
        return;
      }
      const size = [...why].length;
      if (size > WHY) {
        run.find(`Cut the why of ${where} in targets.json to ${WHY} characters: it has ${size}.`);
      }
      characters(run, 'targets.json', `why of ${where}`, why, { oneLine: true });
    });
    const solution = sections(list, 2).slice(1).find((one) => one.title === 'Proposed solution');
    if (!solution) return;
    // A solution with no ### part is one part: it opens with one destination line too.
    const parts = sections(solution.lines, 3);
    const units = parts.length > 1 ? parts.slice(1) : parts;
    for (const unit of units) {
      const name = unit.title === null ? '## Proposed solution'
        : `the part ${quote(brief(unit.title))}`;
      const first = unit.lines.find((line) => !blank(line));
      const found = first && !first.fenced && DESTINATION_LINE.exec(first.text.trim());
      const lines = unit.lines
        .filter((line) => !line.fenced && DESTINATION_LINE.test(line.text.trim()));
      if (!found) {
        run.find(`Open ${name} of proposal.md with the line of its destination.\nWrite ` +
          '"Destination: `<id>`" right under its heading, with an id of targets.json.');
      } else if (!ids.has(found[1])) {
        const whole = unit.title === null;
        run.find(`Add ${quote(brief(found[1], 24))} to targets.json, or change the destination ` +
          `of ${whole ? name : 'its part'}.\n${whole ? name : `The part ${quote(unit.title)}`} ` +
          'has that id, and targets.json does not.');
      }
      if (lines.length > 1) {
        run.find(`Keep one destination line in ${name} of proposal.md: it has ${lines.length}.` +
          '\nWrite a change that goes to two destinations as two parts.');
      }
    }
  }

  // sourceMembers checks the members of entry, the source where of sources.json, against
  // SOURCE_MEMBERS: no other member, each a text of 1 to its most characters, counted as
  // Unicode characters, kind, ref and why present, and the form of kind. characters checks
  // that each text is on one line.
  function sourceMembers(run, where, entry, written) {
    const names = [...SOURCE_MEMBERS.keys()].join(', ');
    for (const key of Object.keys(entry).filter((one) => !SOURCE_MEMBERS.has(one))) {
      run.find(`Remove the member ${quote(brief(key, 24))} from ${where} of sources.json.\n` +
        `A source has only ${names.replace(/, (?=[^,]*$)/, ' and ')}.`);
    }
    for (const [key, most] of SOURCE_MEMBERS) {
      const value = entry[key];
      if (value === undefined && !REQUIRED_MEMBERS.includes(key)) continue;
      if (typeof value !== 'string') {
        run.find(`Write the ${key} of ${where} in sources.json as a text of 1 to ${most} ` +
          `characters: it is ${jsonKind(value)}.`);
        continue;
      }
      // A why of only spaces says nothing, so it counts as empty with written, in a check. A
      // push keeps the count of the contract, since a person may upload the version.
      const size = written && key === 'why' && !value.trim() ? 0 : [...value].length;
      if (size < 1 || size > most) {
        run.find(`Write the ${key} of ${where} in sources.json in 1 to ${most} characters: it ` +
          `has ${size}.`);
      } else if (key === 'kind' && !SOURCE_KIND.test(value)) {
        run.find(`Write the kind of ${where} in sources.json as a lower-case word, such as ` +
          'file.\nA kind starts with a letter, then letters, digits and hyphens. It is ' +
          `${quote(brief(value, 40))}.`);
      }
    }
  }

  // unlistedContainer finds a container that starts with tg_ and that the inputs do not
  // list, as checking-proposals (SKILL.md:42-43: "A `container` that starts with `tg_`")
  // lists. With no inputs, or with the inputs of a run with no store, such as a person's run
  // (personRun), which has no destinations, it finds nothing.
  function unlistedContainer(run, where, container) {
    if (typeof container !== 'string' || !container.startsWith('tg_')) return;
    if (!run.context.inputs || personRun(run.context.inputs, run.context.env,
      run.context.workingFolder)) return;
    const listed = run.context.destinations() || [];
    if (!listed.some((one) => one.id === container)) {
      run.find(`Write an id of destinations in the inputs as the container of ${where} in ` +
        `sources.json.\nThe container ${quote(brief(container, 24))} is none of them.`);
    }
  }


  // runFolders returns lastingFolders of the inputs of context: the folder of each name that a
  // changed file of the fast track may have before its path, or null outside a run, with
  // inputs that cannot be read, or in a run with one folder, which checks no name, as before
  // a run had folders.
  function runFolders(context) {
    const qory = runQory(context);
    return qory === null || oneFolder(qory) ? null : lastingFolders(qory);
  }

  // runQory returns the member qory of the inputs of context, or null outside a run, or with
  // inputs that cannot be read.
  function runQory(context) {
    if (!context.inputs) return null;
    const got = readQory(context.workingFolder || process.cwd(), context.inputs, context.env);
    return got.problem ? null : got.qory;
  }

  // folderTitles returns a function of a section title that reports whether it is a section
  // ## Commands in <name>. In a run with one folder (oneFolder of lib/plan.cjs) there is
  // none: such a title is a section of no kind, as it was before a run had folders.
  function folderTitles(context) {
    const qory = runQory(context);
    const single = qory !== null && oneFolder(qory);
    return (title) => !single && FOLDER_TITLE.test(title);
  }

  // fastTrack checks that the exact change of the fast track has each changed file in a code
  // span, that a file of another folder, `<name>: <path>`, names a folder of the run
  // (runFolders), that sources.json lists each such file as a `file` entry, that no ref of a
  // changed file has a character of a glob, that no changed file is or may be a folder, as
  // folderRef reads its ref, that no changed file matches a pattern of a sensitive area, that a
  // line under "Facts:" of a report of the code explorer that passed its report check names
  // each changed file, as explorerPlaces reads them, and that the newest review read exactly
  // this ## Track and found nothing wrong with it, as
  // checking-proposals (SKILL.md:210: "refuses the fast track unless") lists. fileEntries
  // maps each file of sources.json, as ## Sources lists it, to its ref, the path from the root
  // of its repository, which the patterns match, and its container.
  function fastTrack(run, fast, fileEntries) {
    const files = trackFiles(fast.change);
    if (!files.length) {
      run.find('Write each changed file in a code span in the change under ## Track of ' +
        'proposal.md.');
    }
    // A fact is split by the containers too; a name of ## Track only by the run, as the
    // containers come from the same writer.
    const explored = explorerPlaces(run.context, furtherOf(run.context, [...fileEntries.values()]
      .map((entry) => entry.container).filter((one) => typeof one === 'string')));
    const isFurther = furtherOf(run.context, []);
    const lasting = runFolders(run.context);
    for (const file of files) {
      const { folder, problem } = filesCell(file, true, true);
      const repository = folder.includes('/');
      if (!problem && repository && lasting && !isFurther(folder)) {
        run.find('Name a further repository of the run by its path under ## Track of ' +
          `proposal.md.\n${quote(brief(folder, 56))} is no further repository of the run.`);
      // A further repository of the run is no folder of it, and the run takes it.
      } else if (!problem && !repository && folder !== '.' && lasting && !lasting.has(folder) &&
        !isFurther(folder)) {
        const names = [...lasting.keys()];
        run.find('Write each changed file under ## Track of proposal.md in a folder of the run, ' +
          `or with no name.\n${quote(brief(folder, 56))} is no folder of a change request that ` +
          `every run of the work item has. ${names.length ? `The folders are ` +
            `${names.slice(0, -1).join(', ')}${names.length > 1 ? ' and ' : ''}${names.at(-1)}.`
            : 'The run has none.'}`);
      }
      const entry = fileEntries.get(file);
      if (!entry) {
        run.find('List each changed file in sources.json and ## Sources, or remove it from ' +
          `## Track.\n${quote(file)} is no file of sources.json.`);
      } else if (explored && !explored.has(placeKey(entry.container, entry.ref))) {
        run.find('Write "Standard track." in proposal.md: a changed file is in no fact of the ' +
          `code explorer.\n${quote(file)} is in no line under "Facts:" of a report of the code ` +
          'explorer in .reports/.');
      }
      const ref = entry ? entry.ref : file;
      if (/[*?{}[\]]/.test(ref)) {
        run.find('List each changed file by its exact path under ## Track of proposal.md.\n' +
          `${quote(ref)} has *, ?, {, }, [ or ].`);
      } else if (folderRef(ref)) {
        run.find('List each changed file under ## Track of proposal.md, not a folder.\n' +
          `${quote(ref)} has no extension, so it may be a folder.`);
      }
      const area = areaOf(ref, fast.lists.areas);
      if (area) {
        run.find('Write "Standard track." in proposal.md: a changed file is in a sensitive ' +
          `area.\n${quote(file)} is in the sensitive area ${quote(area.name)} ` +
          `(${quote(area.pattern)}).`);
      }
    }
    const review = trackReview(run.context);
    if (!review) return;
    const where = 'Write "Standard track." in proposal.md: the fast track has no clean ' +
      `review.\n.reports/${review.file}`;
    if (review.error) {
      run.find(`${where} ${review.error}.`);
    } else if (!same(review.lines, fast.lines)) {
      run.find(`${where} reviewed another ## Track.`);
    } else if (review.result !== 'clean') {
      run.find(`${where} has a finding on the fast track.`);
    }
  }

  // verdictTrack returns the fixes for the track of verdict, the body of the verdict that the
  // run recorded, against ## Track of text, the proposal.md at the top of the artifact folder:
  // the same id, fast-track or the lower-case word before " track", and on the fast track the
  // text after "Reason: " as the reason, compared exactly. A proposal with no ## Track, or one
  // whose first line starts with no track, gives none: the check of the draft reports it.
  function verdictTrack(text, verdict) {
    const found = trackLine(text);
    if (!found) return [];
    const { id, body } = found;
    const reason = id === TRACK_LISTS.track && /^Reason: (\S.*)$/.exec(body[1] || '');
    // The id of a track is one word of ## Track; a long one goes on the line of the cause.
    const flag = id.length > 20 ? '--track <id>' : `--track ${id}`;
    const again = `Record the verdict again with ${flag}` +
      (reason ? ' and --track-reason "<text after Reason:>".' : '.') +
      (id.length > 20 ? `\nThe id is ${quote(id)}.` : '');
    const { track } = verdict;
    if (track === undefined) return [`${again}\nThe verdict has no track.`];
    if (!isObject(track) || typeof track.id !== 'string') {
      return [`${again}\nThe verdict's track is ${jsonKind(track)} with no text id.`];
    }
    if (track.id !== id) {
      return [`${again}\nThe verdict has the track ${quote(track.id)}, and proposal.md the ` +
        `${quote(id)} track.`];
    }
    if (reason && track.reason !== reason[1]) {
      return [`${again}\nThe verdict has another reason than the line "Reason: " of ## Track.`];
    }
    return [];
  }

  return {
    type: 'proposal',
    main: 'proposal.md',
    words: 'proposal',
    reviewer: 'proposal-reviewer',
    check: proposal,
    // proposal finds a missing proposal.md: a proposal version has exactly one.
    mainOptional: true,
    allowed: (name) => ['proposal.md', 'sources.json', 'targets.json'].includes(name) ||
      WIREFRAME.test(name),
    // A proposal needs proposal.md or sources.json: its wireframes alone are no draft.
    draft: (names) => names.some((name) => /\.(md|json)$/.test(name)),
    // end and end --offline compare the track of the recorded verdict with proposal.md.
    verdict: verdictTrack,
    // replyCheck of core skips ## Sources, whose items are the titles of pages and
    // files, and ## Commands, whose cells are commands, as the limits skip both sections.
    uncheckedSections: ['Sources', 'Commands'],
  };
};
