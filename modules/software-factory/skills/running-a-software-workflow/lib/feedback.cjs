// What the type feedback, its question rule and the verb feedback share: the sources of the
// notes of a work item, the stored feedback, and the words of a person in a text of a run.
'use strict';

const path = require('node:path');

module.exports = (lib) => {
  const { CONTROL_ALL, Missing, bareId, cleanNote: clean, commentKey, isObject, readFile,
    sentenceParts } = lib;

  const FILE = 'feedback.json';
  // The sort of a point of the fast track that asks for more than the kind of the proposal: no
  // step builds it, and the build report of the fast track lists it under ## Left out.
  const OUTSIDE_SORT = 'outside';

  // The ids of Qory Apiary that a note can have, and the kind of the source of each: a note of
  // a gate (gd_), of an escalation (es_) or of Run another round (rc_), each free text, and an
  // answer (an_). A note with no id, or with an id of another form, is a comment (cm_).
  const NOTE_ID = /^(gd|es|an|rc)_[0-9a-z]{1,32}$/;
  const KINDS = { gd: 'note', es: 'note', rc: 'note', an: 'answer', cm: 'comment' };
  // The kinds of a note of `work-item show` that a person wrote. A comment and the instruction
  // of a take in from a change request, comment and take_in, have no id.
  const WRITTEN = ['request_changes', 'move', 'escalation', 'answer', 'comment', 'take_in'];

  // The most words of wordsOf.
  const MAX_WORDS = 20;

  // kindOf returns the kind of the source with id.
  const kindOf = (id) => KINDS[id.slice(0, 2)];

  // written returns { note, id, text } for each note of notes, the list notes[] of `work-item
  // show`, that a person wrote and that has a text: id is that of its source.
  const written = (notes) => notes.filter((note) => isObject(note) &&
    WRITTEN.includes(note.kind) && typeof note.note === 'string' && typeof note.at === 'string')
    .map((note) => {
      const text = clean(note.note);
      const known = typeof note.id === 'string' && NOTE_ID.test(note.id);
      return { note, id: known ? note.id : commentKey(note.at, text), text };
    }).filter(({ text }) => text.trim());

  // spotOf returns the place that on, the `on` of a review comment, names, as one line, or null
  // for none. Each text of on comes from a page or a person, so it is a JSON string: it cannot
  // start a line of its own.
  function spotOf(on) {
    if (!isObject(on)) return null;
    if (Number.isInteger(on.run)) return `the whole round of run ${on.run}`;
    if (typeof on.artifact !== 'string' || !Number.isInteger(on.version)) return null;
    const { words, selector } = isObject(on.element) ? on.element : {};
    const spot = { screen: on.screen, element: words, selector, sentence: on.quote,
      criterion: on.criterion, file: on.file };
    const name = typeof on.name === 'string' && on.name !== 'main'
      ? ` ${JSON.stringify(clean(on.name))}` : '';
    const artifact = `${clean(on.artifact).replace(/\s+/g, ' ')}${name}`;
    return [`${artifact} version ${on.version}`, ...Object.entries(spot)
      .filter(([, value]) => typeof value === 'string')
      .map(([key, value]) => `${key} ${JSON.stringify(clean(value))}`)].join(', ');
  }

  // commentsOf returns { comment, spot } by the id of the source of each note of notes that has
  // `comment`, the id of a review comment in the artifact review-comments: spot is what spotOf
  // returns. A note of a Qory Apiary that sends no `comment` has no entry.
  const commentsOf = (notes) => new Map(written(notes)
    .filter(({ note }) => typeof note.comment === 'string' && /^[a-z0-9-]+$/.test(note.comment))
    .map(({ note, id }) => [id, { comment: note.comment, spot: spotOf(note.on) }]));

  // sourcesOf returns the source of each note of notes, the list notes[] of `work-item show`,
  // that a person wrote and that has a text, once each, oldest first. An answer to a question
  // is a source with its id an_. The source of a note of the kind comment, which can be of
  // anyone, has acted_by: the name of the member who clicked it, or null when the note names
  // none. The words of every other note are a member's.
  function sourcesOf(notes) {
    const out = new Map();
    const nameOf = (person) => (isObject(person) && typeof person.name === 'string'
      ? clean(person.name).replace(/\s+/g, ' ').trim() : '');
    for (const { note, id, text } of written(notes)) {
      const name = nameOf(note.by);
      out.set(id, { kind: kindOf(id), id, at: note.at, ...(name ? { by: name } : {}),
        ...(note.kind === 'comment' ? { acted_by: nameOf(note.acted_by) || null } : {}), text });
    }
    return [...out.values()];
  }

  // questionsOf returns, for each source of an answer in sources, oldest first, { question,
  // option, note }: question is the id of the question in questions, the objects of the newest
  // questions, that has the answer: one whose answer, or an earlier answer in its history, has
  // the text of the source and its time, to the second. A missing or unreadable time matches
  // no source. The text of an answer note is the title of the option, else the note of the
  // answer, so option is the title of the option that the person picked, when the answer has
  // one, and note the note that the person wrote beside it, when it is not blank. Each answer
  // of a question pairs with one source. A source with no such question has none.
  // shortcut: two answers with one time and one text pair with their questions in the order
  // of the questions, which can differ from the order in which the person gave them; replace
  // when a note has the id of its question.
  function questionsOf(sources, questions) {
    const second = (at) => Math.floor(Date.parse(at) / 1000);
    const words = (answer) => [answer.option, answer.note].find((one) => typeof one === 'string');
    const given = questions.filter((question) => typeof question.id === 'string')
      .flatMap((question) => [question.answer,
        ...(Array.isArray(question.history) ? question.history : [])]
        .filter((answer) => isObject(answer) && words(answer))
        .map((answer) => ({ id: question.id, at: second(answer.at), text: clean(words(answer)),
          option: typeof answer.option === 'string' ? answer.option : undefined,
          note: typeof answer.option === 'string' && typeof answer.note === 'string' &&
            answer.note.trim() ? clean(answer.note) : undefined })));
    const out = new Map();
    for (const source of sources) {
      if (source.kind !== 'answer') continue;
      const place = given.findIndex((one) => one.text === source.text &&
        one.at === second(source.at));
      if (place < 0) continue;
      const { id, option, note } = given[place];
      out.set(source.id, { question: id, ...(option === undefined ? {} : { option }),
        ...(note === undefined ? {} : { note }) });
      given.splice(place, 1);
    }
    return out;
  }

  // lists reports whether data, a feedback, has a source with the id of source.
  const lists = (data, source) => data.sources.some((one) => one.id === source.id);

  // pairingOrder returns the sources in the order that questionsOf pairs them in, so that
  // `feedback open` and the check of feedback pair equal answers alike: the sources of stored,
  // the newest feedback, then each of open, the sources of the notes, that stored lacks.
  const pairingOrder = (stored, open) => [...stored.sources,
    ...open.filter((source) => !lists(stored, source))];

  // feedbackOf returns the JSON value of text when it has the two lists of a feedback, or null.
  function feedbackOf(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return null;
    }
    return isObject(data) && ['sources', 'points'].every((key) => Array.isArray(data[key]) &&
      data[key].every(isObject)) ? data : null;
  }

  // storedFeedback returns the newest version of feedback, as Context.history reads it, so
  // that a withdrawal drops no source; with no version, it has no source and no point.
  function storedFeedback(context) {
    const newest = context.history('feedback', FILE);
    if (!newest) return { sources: [], points: [] };
    const data = feedbackOf(newest.text);
    if (!data) {
      throw new Missing('Pull the artifacts again.\nfeedback version ' +
        `${newest.number} has no list of sources and no list of points.`);
    }
    return data;
  }

  // pointNumber returns the number of the id of a point, 3 for p3, or 0 for any other value.
  const pointNumber = (id) => {
    const found = /^p([1-9][0-9]{0,2})$/.exec(String(id));
    return found ? Number(found[1]) : 0;
  };

  // revertCounts reports whether row, a row of a build ledger, is a done step revert that
  // counts, with head the commit that the checkout is on, or null: not one that made a commit
  // while head is still at its base, the head on which it began, because qory did not push
  // that commit, so the attempt is on the branch again. The rule reads no history, as a
  // checkout of depth 1 has none.
  const revertCounts = (row, head) => row.id === 'revert' && row.state === 'done' &&
    !(row.commit !== row.base && head === row.base);

  // folderOf returns the folder of row: its member folder, else '.', the working folder.
  const folderOf = (row) => (typeof row.folder === 'string' ? row.folder : '.');

  // attemptBase returns the base of the first row in the folder name of the newest attempt of
  // the fast track in steps, the rows of a build ledger in their order, or null when that
  // attempt has no row there, nor a base in folder_bases of a step with no folder that commits
  // in each folder of its change (trackStep of lib/short-path.cjs): the attempt is the rows of
  // the workflow implement-fast-track after the newest step revert of that folder that counts
  // (revertCounts, with head, the head of the folder) before the newest step of id step, the
  // step of the fast track. The base is where the attempt began in that folder, so a revert to
  // it keeps the commits of the change request before it.
  const attemptBase = (steps, name, head, step) => {
    const newest = steps.findLastIndex((row) => isObject(row) && row.id === step);
    if (newest < 0) return null;
    const from = steps.slice(0, newest).findLastIndex((row) => isObject(row) &&
      folderOf(row) === name && revertCounts(row, head)) + 1;
    // A row of the folder has its base; a step with no folder has the base of each other
    // folder where it committed in folder_bases, which the check of the build ledger checks.
    const baseIn = (row) => {
      if (!isObject(row) || row.workflow !== 'implement-fast-track') return null;
      if (folderOf(row) === name) return typeof row.base === 'string' ? row.base : null;
      const other = name !== '.' && Array.isArray(row.folder_bases)
        ? row.folder_bases.find((one) => isObject(one) && one.folder === name) : null;
      return other && typeof other.base === 'string' ? other.base : null;
    };
    for (const row of steps.slice(from)) {
      const base = baseIn(row);
      if (base) return base;
    }
    return null;
  };

  // headOf returns the head of the folder of row from heads: a function of the name of a
  // folder, as headsOf of lib/start.cjs returns it, or one commit for rows of one folder.
  const headOf = (heads, row) => (typeof heads === 'function' ? heads(folderOf(row)) : heads);

  // revertAt returns the place of the newest step revert that counts in steps, the rows of a
  // build ledger in their order, as revertCounts reads it with the head of its folder in heads,
  // or -1: a revert restores the tree at the start of the work branch of its folder, so it takes
  // back the work of each row of that folder before it. A work item can switch tracks both ways.
  const revertAt = (steps, heads) => steps.findLastIndex((row) =>
    revertCounts(row, headOf(heads, row)));

  // standing returns the rows of steps, in their order, after the newest step revert of their
  // folder that counts, as revertAt finds it with heads. A row with no folder is of the working
  // folder. A point closes, and a step counts as built, only with a row of these (builtRows).
  const standing = (steps, heads) => {
    const since = new Map();
    for (const name of new Set(steps.map(folderOf))) {
      const rows = steps.filter((row) => folderOf(row) === name);
      const at = revertAt(rows, heads);
      since.set(name, at < 0 ? -1 : steps.indexOf(rows[at]));
    }
    return steps.filter((row, at) => at > since.get(folderOf(row)));
  };

  // lost reports whether the commit of row, a done row of steps, is not on the branch: a step
  // made it, and the checkout does not have it in the history of its head, but has there a
  // commit where row or a row before it in its folder began, or the base of the branch, down to
  // which qory fetches the history (cut of headsOf in lib/start.cjs). A review session has no
  // checkout, and another folder of the run can have only its head commit, so there a done row
  // counts as built. A step that made no commit has none to lose, such as plan, but one that
  // ended on the lost commit of another step is lost too: its work can be in that commit. A row
  // that rewritten reports is not lost.
  const lost = (row, steps, heads) => {
    const has = (commit) => heads.has(folderOf(row), commit);
    const rows = steps.filter((one) => folderOf(one) === folderOf(row));
    const until = rows.slice(0, rows.indexOf(row) + 1);
    const cut = heads.cut(folderOf(row));
    const bases = new Set([...until.map((one) => one.base), ...(cut ? [cut] : [])]);
    return until.some((one) => one.commit === row.commit && one.commit !== one.base) &&
      !has(row.commit) && [...bases].some(has) && !rewritten(row, steps, heads);
  };

  // rewritten reports whether a member's session rewrote the commit of row, a done row of steps
  // whose commit is not in the history of the head, and the head still has its work, as
  // rewritten of headsOf in lib/start.cjs finds it with heads. A step that made no commit has
  // the work of the step that made the one on which it ended.
  function rewritten(row, steps, heads) {
    const rows = steps.filter((one) => folderOf(one) === folderOf(row));
    const maker = rows.slice(0, rows.indexOf(row) + 1).findLast((one) =>
      one.commit === row.commit && one.commit !== one.base);
    const commits = rows.map((one) => one.commit).filter((one) => typeof one === 'string');
    return Boolean(maker) && heads.rewritten(folderOf(row), maker.base, row.commit,
      [...new Set(commits.reverse())]);
  }

  // builtRows returns the done rows of steps that stand and whose commit is on the branch: the
  // steps that count as built. heads is what headsOf of lib/start.cjs returns.
  const builtRows = (steps, heads) => standing(steps, heads).filter((row) =>
    row.state === 'done' && !lost(row, steps, heads));

  // ledgerSteps returns the rows of the newest build ledger, or none.
  function ledgerSteps(context) {
    const newest = context.newest('build-ledger', 'build-ledger.json');
    return newest ? lib.parseJson(newest.text, `build-ledger version ${newest.number}`,
      'steps').steps.filter(isObject) : [];
  }

  // openFixes returns the fix points of data, a feedback, that Build has not built: each with
  // no row fix:<id> among builtRows of the newest build ledger with heads.
  function openFixes(context, data, heads) {
    const done = new Set(builtRows(ledgerSteps(context), heads).map((step) => step.id));
    return data.points.filter((point) => point.sort === 'fix' && !done.has(`fix:${point.id}`));
  }

  // readableFeedback returns the feedback that a check of questions reads: in a check, the
  // draft at the top of the artifact folder, else the newest version; null when none is
  // readable.
  function readableFeedback(context) {
    const top = path.join(context.root, FILE);
    try {
      if (context.mode === 'check' && lib.lexists(top)) {
        return feedbackOf(readFile(lib.draftFile('check', context.root, top), FILE));
      }
      const newest = context.newest('feedback', FILE);
      return newest && feedbackOf(newest.text);
    } catch (error) {
      // A link is no draft, and the check of feedback reports a store that lacks a version.
      if (!(error instanceof Missing)) throw error;
      return null;
    }
  }

  // wordsOf returns the words of a person that a text of a run quotes: the first sentence of
  // quote with no Markdown, no double quote and no mark at its end, \u2026 for the id of an item,
  // and at most MAX_WORDS words, with \u2026 for the rest.
  function wordsOf(quote) {
    // The first characters have more words than a text quotes, and bound the work.
    const text = quote.slice(0, 2000).replace(/\s+/g, ' ').replace(CONTROL_ALL, '')
      .replace(/^(?: ?(?:#{1,6}|>|[-*+]|\d+[.)]) )+/, '').replace(/`|\*\*|__/g, '')
      .replace(/(^|\s)[*_]+(?=\S)/g, '$1').replace(/(\S)[*_]+(?=[\s.,;:!?]|$)/g, '$1')
      .replace(/["\u201c\u201d]/g, '\'').trim();
    const [first = ''] = sentenceParts(text);
    let words = first.trim().replace(/[.!?\u2026]+('?)$/, '$1');
    for (let id = bareId(words, { prefixes: lib.itemIds }); id;) {
      const next = words.replaceAll(new RegExp(`(?<![\\p{L}\\p{N}])${id}(?!\\d)`, 'gu'), '\u2026');
      if (next === words) break;
      words = next;
      id = bareId(words, { prefixes: lib.itemIds });
    }
    const list = words.split(' ').filter(Boolean);
    return list.length > MAX_WORDS ? `${list.slice(0, MAX_WORDS).join(' ')} \u2026`
      : list.join(' ') || '\u2026';
  }

  // FORMS are the words that follow the quoted words: the readings, the proof, or the change
  // of a criterion in a comment.
  const FORMS =
    /^ (?:can mean \S.* or \S|cannot be built as written: \S|(?:adds|changes|removes) \S)/;

  // aboutOf returns the about of the question of point.
  const aboutOf = (point) => (point.item === undefined
    ? { type: 'feedback', name: 'main', item: point.id }
    : { type: 'acceptance-criteria', name: 'main', item: point.item });

  // pointQuestion returns the findings of the rule for question, named who, the question of
  // point: 2 to 4 options, a context with the words of point in double quotes, each reading or
  // the proof after them, and the about of point. With no point, any words in double quotes
  // count, and the about is not compared.
  function pointQuestion(question, who, point) {
    const finds = [];
    const count = Array.isArray(question.options) ? question.options.length : 0;
    if (count < 2 || count > 4) {
      finds.push(`Give ${who} 2 to 4 options.\n${who} has ${count}.`);
    }
    const text = (typeof question.context === 'string' ? question.context : '')
      .replace(/\s+/g, ' ');
    const words = point ? wordsOf(point.quote) : null;
    const parts = words === null ? text.split(/"[^"]+"/) : text.split(`"${words}"`);
    if (parts.length < 2) {
      finds.push(`Quote the person's words in the context of ${who}.\n` +
        (words === null ? 'Put them in double quotes.' : `The words are "${words}".`));
    } else if (!parts.slice(1).some((part) => FORMS.test(part))) {
      finds.push(`Write each reading or the proof after the words in the context of ${who}.\n` +
        'The forms are "<words>" can mean <reading> or <reading>, "<words>" cannot be built ' +
        'as written: <cause>, and "<words>" changes <criterion>.');
    }
    const about = isObject(question.about) ? question.about : {};
    const want = point ? aboutOf(point) : about;
    if (['type', 'name', 'item'].some((key) => about[key] !== want[key])) {
      finds.push(`Set about of ${who} to ${want.item} of ${want.type} main.\nThe question is ` +
        `of ${point.id}.`);
    }
    return finds;
  }

  return { OUTSIDE_SORT, attemptBase, commentsOf, builtRows, kindOf, ledgerSteps, lists, openFixes,
    pairingOrder, pointQuestion, questionsOf, pointNumber, readableFeedback, revertAt,
    revertCounts, rewritten, sourcesOf, standing, storedFeedback, wordsOf };
};
