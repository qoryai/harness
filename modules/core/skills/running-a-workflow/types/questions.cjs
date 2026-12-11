// The check of the type questions: questions.json, as writing-questions lists its rules.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const {
  CONTROL_ALL, REFUSED_ALL, isObject, jsonKind, label, entries, parseJson, plural, quote, short,
  sized, valueText,
} = require('../lib/base.cjs');
const { runNumber } = require('../lib/context.cjs');
const {
  MARKDOWN, bareId, characters, counted, links, sentences, words,
} = require('../lib/markdown.cjs');
const changeRecords = require('../lib/change-records.cjs');

const qNumber = (id) => Number((/^q(\d+)$/.exec(id) || ['', 'NaN'])[1]);

// The form of the type of an output, as qory's questions format has it.
const TYPE_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// The words of the two forms of about, for the line after a fix.
const ABOUT_FORMS = 'The forms are {"work_item": true}, and {"type": ..., "name": ...} with an ' +
  'optional "item".';

// outputs returns each output of the work item that the run can read, as "<type>/<name>": each
// name that index.json lists with a version that counts, each name of the store with a version
// folder, and in a check, the main of each type of registry whose draft is at the top of the
// artifact folder. A withdrawn name is none of them.
function outputs(context, types) {
  const out = new Set();
  for (const artifact of context.index ? context.index.artifacts : []) {
    const name = artifact.name || 'main';
    if (!context.withdrawn(artifact.type, name) && context.counts(artifact.type, name).length) {
      out.add(`${artifact.type}/${name}`);
    }
  }
  const folders = (dir) => {
    try {
      return fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
    } catch {
      return [];
    }
  };
  for (const type of folders(context.store)) {
    for (const name of folders(path.join(context.store, type))) {
      if (folders(path.join(context.store, type, name)).some((one) => /^v[0-9]{1,9}$/.test(one)) &&
        !context.withdrawn(type, name)) out.add(`${type}/${name}`);
    }
  }
  if (context.mode === 'check') {
    for (const def of types) {
      if (def.main && fs.existsSync(path.join(context.root, def.main))) out.add(`${def.type}/main`);
    }
  }
  return out;
}

// aboutCheck checks about of question, which in a new question, or one whose about differs from
// earlier, the same question in the newest questions, is set to the work item or to an output
// that the run can read, as readable returns it. Its item has the form and is one of the ids
// of the reader of the type's items, from the registry; for a type with no reader, the item is
// 1 to 32 characters on one line, as qory's questions format requires. A question with an
// option that has a proposal has an output as about: with an item, the proposal is the new
// wording of that entry, and with none, the wording of a new entry of the output:
// writing-questions (SKILL.md:95-103: "the wording of a new entry"), and
// writing-questions (SKILL.md:221-222, 228: "with a `proposal` in a question about the work").
// For an output, each rule that a module registered for the type of the output, in
// registry.questionRules, then checks the question, with the context and earlier.
function aboutCheck(run, which, question, earlier, readable) {
  run.did('about');
  const { about } = question;
  const who = short(which, 24);
  if (about === undefined) {
    run.find(`Add about to ${who}: {"work_item": true}, or the type and name of an output.\n` +
      `${which} has no about.`);
    return;
  }
  const workItem = isObject(about) && about.work_item === true && Object.keys(about).length === 1;
  const output = isObject(about) && !('work_item' in about) &&
    typeof about.type === 'string' && typeof about.name === 'string';
  if (!workItem && !output) {
    // A list or an object shows as its kind, so that no value of any depth is walked. JSON
    // text escapes each control character; the refused characters are removed.
    const value = about !== null && typeof about === 'object'
      ? jsonKind(about)
      : short(JSON.stringify(about).replace(REFUSED_ALL, ''), 60);
    run.find(`Write about of ${who} in one of its two forms.\nIt is ${value}.\n${ABOUT_FORMS}`);
    return;
  }
  if (output && !outputForm(run, which, about)) return;
  const options = Array.isArray(question.options) ? question.options : [];
  if (workItem && options.some((option) => isObject(option) && 'proposal' in option)) {
    run.find(`Give about of ${who} an output: an option of it has a proposal.\nAbout is the ` +
      'work item.');
    return;
  }
  // A record of a change meets no rule of a module: lib/change-records.cjs checks it.
  if (output && !changeRecords.isRecord(question, readable().changeKinds)) {
    for (const rule of readable().rules.filter((one) => one.type === about.type)) {
      for (const text of rule.check(question, who, { context: run.context, earlier })) {
        run.find(text);
      }
    }
  }
  if (workItem || (earlier && sameJson(about, earlier.about))) return;
  const { outputs: names, known, items } = readable();
  const shown = `${about.type} ${about.name}`;
  // In a check, the draft of a type that no module checks, such as a mockup, can lie anywhere
  // in the artifact folder, so only a push, through index.json, refuses such an output.
  const unseen = run.context.mode === 'check' && !known.has(about.type);
  if (!names.has(`${about.type}/${about.name}`) && !unseen) {
    run.find(`Set about of ${who} to an output that the run can read, or to the work item.\n` +
      `The run can read no ${short(shown, 80)}.`);
    return;
  }
  if (about.item === undefined) return;
  const reader = items.find((one) => one.type === about.type);
  if (!reader) {
    const item = typeof about.item === 'string' ? about.item : '';
    const size = [...item].length;
    if (size < 1 || size > 32 || item.match(CONTROL_ALL) || item.match(REFUSED_ALL)) {
      run.find(`Write about.item of ${who} as 1 to 32 characters on one line.\n` +
        `It is ${valueText(about.item)}.`);
    }
    return;
  }
  if (typeof about.item !== 'string' || !reader.form.test(about.item)) {
    run.find(`Write about.item of ${who} as an id of ${short(about.type, 40)}, such as ` +
      `${reader.example}.\nIt is ${valueText(about.item)}.`);
    return;
  }
  const ids = reader.read(run.context, about.name);
  if (ids && !ids.has(about.item)) {
    run.find(`Set about.item of ${who} to an entry that ${short(shown, 40)} has.\nIt has ` +
      `no ${about.item}.`);
  }
}

function questionsCheck(run, files) {
  let prefixes = null;
  const list = parseJson(files.get('questions.json'), 'questions.json', 'questions').questions;
  const all = entries(run, list, 'question', 'questions.json');
  const previous = run.context.newest('questions', 'questions.json');
  const stored = previous
    ? parseJson(previous.text, `questions version ${previous.number}`, 'questions')
      .questions.filter(isObject)
    : [];
  const old = new Map(stored.map((question) => [question.id, question]));
  const highest = stored.reduce((most, question) => {
    const number = qNumber(question.id);
    return Number.isFinite(number) ? Math.max(most, number) : most;
  }, 0);
  const places = new Map(list.map((entry, place) => [entry, place]));
  if (previous) keptOrder(run, all, stored, previous.number);
  // The run's number, read once, and only for a new question.
  let number;
  const ours = () => {
    if (number === undefined) number = runNumber(run.context);
    if (number !== null) run.did('run numbers');
    return number;
  };
  const seen = new Set();
  // What the run can read, read once, and only when an about is set to an output.
  let read = null;
  const readable = () => {
    if (!read) {
      const { types, items, questionRules, changeKinds, ids } = require('./points.cjs')
        .registryOf(run.context.plugin);
      read = { outputs: outputs(run.context, types), items: items || [],
        rules: questionRules || [], changeKinds: changeKinds || [], ids: ids || [],
        known: new Set(types.filter((one) => one.main).map((one) => one.type)) };
    }
    return read;
  };
  all.forEach((question) => {
    const which = label(question, 'question', places.get(question) + 1);
    // writing-questions (SKILL.md:91-92, 115-116, 213-214: "a number that no question"):
    // each id once, and follows lists only earlier ids.
    run.did('ids and follows');
    if (seen.has(question.id)) run.find('Give each question in questions.json a different id.\n' +
      `${which} is there twice.`);
    for (const id of Array.isArray(question.follows) ? question.follows : []) {
      if (!seen.has(id)) {
        run.find(`List in follows of ${short(which, 24)} only questions before it.\n` +
          `${quote(id)} in follows of ${which} is not before it.`);
      }
    }
    seen.add(question.id);
    aboutCheck(run, which, question, old.get(question.id), readable);
    // writing-questions (SKILL.md:117-126, 211-212: "the options the run considered, 2 to 4"): a
    // decided question has 2 to 4 options, none recommended, and a decision; a chosen option is the
    // title of an option.
    run.did('decided questions');
    const options = (Array.isArray(question.options) ? question.options : []).filter(isObject);
    const titles = options.map((option) => option.title);
    if (question.state === 'decided') {
      if (titles.length < 2 || titles.length > 4) {
        run.find(`Give the decided ${short(which, 24)} the 2 to 4 options that the run ` +
          `considered.\n${which} has ${titles.length}.`);
      }
      if (options.some((option) => 'recommended' in option)) {
        run.find(`Remove recommended from the options of the decided ${short(which)}.\nAn ` +
          `option of ${which} has recommended.`);
      }
      if (!isObject(question.decision)) run.find(`Add a decision to the decided ${which}.`);
    }
    for (const key of ['decision', 'answer']) {
      const chosen = question[key];
      if (isObject(chosen) && chosen.option != null && !titles.includes(chosen.option)) {
        run.find(`Set ${key}.option of ${short(which, 24)} to the title of one of its ` +
          `options.\n${key}.option of ${which} is ${quote(chosen.option)}, the title of none.`);
      }
    }
    // writing-questions (SKILL.md:93, 137, 181: "plain text on one line with no tab:"): members
    // read question, context, title and explanation; question and title have no tab, and title
    // no line feed.
    if (typeof question.question === 'string') {
      const where = `question of ${which}`;
      characters(run, 'questions.json', where, question.question, { oneLine: true });
    }
    if (typeof question.context === 'string') {
      characters(run, 'questions.json', `context of ${which}`, question.context);
      links(run, 'questions.json', `context of ${which}`, question.context);
    }
    if (isObject(question.decision) && typeof question.decision.reason === 'string') {
      characters(run, 'questions.json', `reason of ${which}`, question.decision.reason);
    }
    options.forEach((option, place) => {
      const where = `option ${place + 1} of ${which}`;
      if (typeof option.title === 'string') {
        characters(run, 'questions.json', `title of ${where}`, option.title, { oneLine: true });
      }
      if (typeof option.explanation === 'string') {
        characters(run, 'questions.json', `explanation of ${where}`, option.explanation);
      }
      if (typeof option.proposal === 'string') {
        characters(run, 'questions.json', `proposal of ${where}`, option.proposal);
      }
    });
    // writing-questions (SKILL.md:67-68: "in at most 2 sentences and at most 40 words"):
    // a reason that the newest questions do not have. A reason stored before this rule passes.
    const reason = isObject(question.decision) ? question.decision.reason : undefined;
    const earlier = old.get(question.id);
    const storedReason = earlier && isObject(earlier.decision)
      ? earlier.decision.reason
      : undefined;
    if (typeof reason === 'string' && reason !== storedReason) {
      run.did('reasons');
      const said = sentences(reason);
      if (said > 2) {
        run.find(`Cut the reason of ${short(which)} to 2 sentences.\nThe reason of ${which} has ` +
          `${said}.`);
      }
      if (words(reason) > 40) {
        run.find(`Cut the reason of ${short(which)} to 40 words.\nThe reason of ${which} has ` +
          `${words(reason)}.`);
      }
    }
    optionsCheck(run, which, question, earlier);
    // writing-questions (SKILL.md:93-94: "one sentence of 1 to 500 characters"): a question
    // whose text is new or changed is one sentence of 1 to 500 characters with no Markdown. A
    // text stored before this rule passes.
    if (!earlier || !sameJson(question.question, earlier.question)) {
      run.did(earlier ? 'changed questions' : 'limits of new questions');
      sized(run, question.question, `the question of ${which}`, 500);
      if (typeof question.question === 'string') {
        const count = sentences(question.question);
        if (count !== 1) {
          run.find(`Write the question of ${short(which)} as one sentence.\nThe question of ` +
            `${which} has ${count}.`);
        }
        if (MARKDOWN.test(question.question)) {
          run.find(`Write the question of ${short(which, 24)} as plain text, with no Markdown ` +
            `mark.\nThe question of ${which} has a Markdown mark.`);
        }
      }
    }
    if (earlier) {
      keptQuestion(run, which, earlier, question, previous.number);
      return;
    }
    newQuestion(run, which, question, ours);
    // writing-questions ("Record a change"): a new record of a change has its two options,
    // and what changed and why as one short sentence each, for a member.
    if (changeRecords.isRecord(question, readable().changeKinds)) {
      const { changeKinds, ids } = readable();
      changeRecords.check(run, which, question, list, changeKinds, ids);
    }
    // writing-questions (SKILL.md:104-110, 181-183: "Markdown of 1 to 20000 characters"): in
    // a new question, context is 1 to 20000 characters and at most 120 words, title 1 to 200
    // characters, and explanation 1 to 2000 characters and at most 2 sentences.
    run.did('limits of new questions');
    // writing-questions (SKILL.md:104-112: "the fact that the answer depends on"): a new open
    // question has a context with a character other than a space, and a list of options,
    // empty when it asks for a value.
    run.did('asks');
    const noContext = question.context === undefined ||
      (typeof question.context === 'string' && question.context.trim() === '');
    if (question.state === 'open' && noContext) {
      run.find(`Add a context to ${short(which)} that starts with the deciding fact.\n${which} ` +
        'has no context.');
    }
    if (question.state !== 'decided' && !Array.isArray(question.options)) {
      run.find(`Add options to ${short(which, 24)}: 1 to 4 options, or [] when it asks for a ` +
        `value.\nThe options of ${which} are ${jsonKind(question.options)}.`);
    }
    sized(run, question.context, `the context of ${which}`, 20000, { optional: true });
    if (typeof question.context === 'string') {
      const count = words(counted(question.context, false));
      if (count > 120) {
        run.find(`Cut the context of ${short(which)} to 120 words.\nThe context of ${which} has ` +
          `${count}.`);
      }
    }
    options.forEach((option, place) => {
      const where = `option ${place + 1} of ${which}`;
      sized(run, option.title, `the title of ${where}`, 200);
      sized(run, option.explanation, `the explanation of ${where}`, 2000);
      sized(run, option.proposal, `the proposal of ${where}`, 2000, { optional: true });
      if (typeof option.explanation !== 'string') return;
      const count = sentences(option.explanation);
      if (count > 2) {
        run.find(`Cut the explanation of ${short(where)} to 2 sentences.\nThe explanation of ` +
          `${where} has ${count}.`);
      }
    });
    // writing-questions (SKILL.md:108-110: "Write the words of the item in quotes"): words in
    // quotes beside the id of an item, in each text that members read.
    run.did('ids');
    const texts = [['the question', question.question], ['the context', question.context],
      ...options.flatMap((option, place) => [
        [`the title of option ${place + 1}`, option.title],
        [`the explanation of option ${place + 1}`, option.explanation]])];
    for (const [what, text] of texts) {
      // The prefixes of ids come from the modules of the plugin, read once per check.
      if (typeof text === 'string' && !prefixes) {
        prefixes = require('./points.cjs').registryOf(run.context.plugin).ids;
      }
      // A record of a change quotes its item in its question, so its texts may name it bare.
      const except = typeof text === 'string' && isObject(question.about) &&
        changeRecords.isRecord(question, readable().changeKinds) ? question.about.item : undefined;
      const id = typeof text === 'string' ? bareId(text, { prefixes, except }) : null;
      if (id) {
        run.find(`Quote the words of ${short(id, 24)} beside it in ${what}.\nThe id ${id} is in ` +
          `${what} of ${which}.`);
      }
    }
    // writing-questions (SKILL.md:63-67: "`q` and a number above every id in the newest"): a
    // decided question's id is q and a number above every id in the newest questions.
    if (question.state !== 'decided' || !previous) return;
    run.did('ids of decided questions');
    if (!(qNumber(question.id) > highest)) {
      run.find(`Give the decided ${short(which)} an id above q${highest}.\nq${highest} is the ` +
        `highest id of questions version ${previous.number}, and ${which} is not above it.`);
    }
  });
}

// keptOrder checks that all, the questions of the draft, keep each question of stored, the
// newest questions, version number, in their order, and that each new question comes after
// them: writing-questions (SKILL.md:197-198: "or adds a question anywhere but after them").
function keptOrder(run, all, stored, number) {
  run.did('kept questions');
  const was = `questions version ${number}`;
  const ids = new Set(all.map((question) => question.id));
  stored.forEach((question, place) => {
    if (ids.has(question.id)) return;
    const which = label(question, 'question', place + 1);
    run.find(`Put ${short(which, 24)} back in questions.json: withdraw a question, never ` +
      `remove it.\n${was} has ${which}, and questions.json does not.`);
  });
  const kept = stored.map((question) => question.id).filter((id) => ids.has(id));
  const keptIds = new Set(kept);
  // The place in the draft of the last question that stored has: a new question before it
  // is a finding, once per id.
  const end = all.findLastIndex((question) => keptIds.has(question.id));
  const early = new Set();
  all.slice(0, Math.max(end, 0)).forEach((question, place) => {
    if (keptIds.has(question.id) || early.has(question.id)) return;
    early.add(question.id);
    const which = label(question, 'question', place + 1);
    run.find(`Put ${short(which, 24)} at the end of questions.json, after the questions that ` +
      `exist.\n${which} stands before ${label(all[end], 'question', end + 1)}, which ${was} has.`);
  });
  // The ids of the draft that stored has, in the draft's order, each once.
  const order = [...new Set(all.map((question) => question.id).filter((id) => keptIds.has(id)))];
  const at = kept.findIndex((id, place) => order[place] !== id);
  if (at === -1) return;
  const [first, later] = [kept[at], order[at]].map((id) => label({ id }, 'question', at + 1));
  run.find(`Keep the questions of ${was} in their order in questions.json.\n${first} comes ` +
    `before ${later} in ${was}, and after it in questions.json.`);
}

// optionsCheck checks the options of question:
// writing-questions (SKILL.md:218-219: "has a question with more than 4 options"): at most 4,
// as a decided question has its own finding in questionsCheck; and
// writing-questions (SKILL.md:186-187: "Mark one option only, list it first"): of options that are
// new or changed from earlier, the same question in the newest questions, at most one has
// recommended: true, and that one is first. Whether one should be recommended is the reviewer's.
function optionsCheck(run, which, question, earlier) {
  if (!Array.isArray(question.options) || question.state === 'decided') return;
  run.did('options');
  const { options } = question;
  if (options.length > 4) {
    run.find(`Cut the options of ${short(which)} to 4.\n${which} has ${options.length}.`);
  }
  if (earlier && sameJson(options, earlier.options)) return;
  const marked = options.flatMap((option, place) => (isObject(option) &&
    option.recommended === true ? [place + 1] : []));
  if (marked.length > 1) {
    run.find(`Keep recommended on one option of ${short(which)} at most.\nOptions ` +
      `${marked.join(', ')} of ${which} are marked.`);
  } else if (marked.length === 1 && marked[0] !== 1) {
    run.find(`List the recommended option of ${short(which)} first.\nOption ${marked[0]} of ` +
      `${which} is the recommended one.`);
  }
}

// outputForm checks the members of about of question, an output, as qory's questions format
// has them, and returns whether each is right: only type, name and item; a type of lower-case
// letters and digits in groups joined by single hyphens, at most 64 bytes; and a name of 1 to
// 64 characters on one line.
function outputForm(run, which, about) {
  const who = short(which, 24);
  const other = Object.keys(about).find((key) => !['type', 'name', 'item'].includes(key));
  if (other !== undefined) {
    run.find(`Remove ${quote(short(other, 16))} from about of ${who}: an output has only type, ` +
      `name and item.\nAbout of ${which} has ${quote(short(other, 16))}.`);
    return false;
  }
  if (!TYPE_NAME.test(about.type) || Buffer.byteLength(about.type) > 64) {
    run.find(`Write about.type of ${who} as a type, such as proposal or mockup.\nIt is ` +
      `${valueText(about.type)}, and a type is lower-case letters and digits in groups joined ` +
      'by single hyphens, at most 64 bytes.');
    return false;
  }
  const size = [...about.name].length;
  if (size < 1 || size > 64 || about.name.match(CONTROL_ALL) || about.name.match(REFUSED_ALL)) {
    run.find(`Write about.name of ${who} as 1 to 64 characters on one line, such as main.\n` +
      `It is ${valueText(about.name)}.`);
    return false;
  }
  return true;
}

// sameJson compares two JSON values: objects by their members in any order, and numbers by value,
// as JSON.parse already reads 3.0 as 3. It walks with a list in place of recursion, so that it
// returns for a value of any depth, with no stack overflow.
function sameJson(a, b) {
  const open = [[a, b]];
  while (open.length) {
    const [one, other] = open.pop();
    if (one === other) continue;
    if (Array.isArray(one) || Array.isArray(other)) {
      if (!Array.isArray(one) || !Array.isArray(other) || one.length !== other.length) {
        return false;
      }
      one.forEach((item, place) => open.push([item, other[place]]));
      continue;
    }
    if (!isObject(one) || !isObject(other)) return false;
    const keys = Object.keys(one);
    if (keys.length !== Object.keys(other).length) return false;
    for (const key of keys) {
      if (!Object.hasOwn(other, key)) return false;
      open.push([one[key], other[key]]);
    }
  }
  return true;
}

// newestAt returns { at, time } of the largest `at` of index, a parsed index.json: the `at`
// of a version or of one of its approvals, as text and in milliseconds, or { at: null, time:
// -Infinity } with no `at` that parses as a time. With no index.json, it returns null.
function newestAt(index) {
  if (!index) return null;
  let found = { at: null, time: -Infinity };
  const list = (value) => (Array.isArray(value) ? value.filter(isObject) : []);
  for (const artifact of list(index.artifacts)) {
    for (const version of list(artifact.versions)) {
      for (const one of [version, ...list(version.approvals)]) {
        const time = typeof one.at === 'string' ? Date.parse(one.at) : NaN;
        if (time > found.time) found = { at: one.at, time };
      }
    }
  }
  return found;
}

// newQuestion checks the state of a question that the newest questions do not have:
// writing-questions (SKILL.md:206-207: "adds an `open` question with a `decision`") and
// writing-questions (SKILL.md:208-209: "adds a decided question whose `decision.run` is not"):
// open with no decision, or decided with a decision by the run that asked it. A decided
// question with no decision has its finding in questionsCheck. With ours, the run's number
// that a check in a run reads, or null:
// writing-questions (SKILL.md:206: "whose `asked.run` is not the run's"): asked.run and
// decision.run are that number. And
// writing-questions (SKILL.md:203: "adds, changes or removes an `answer`"): a new question
// has no answer.
// A new decided question has no `decision.at` later than the largest `at` of index.json, the
// time that a run takes for a decision (SKILL.md of running-a-workflow, "the time is then the
// largest `at` in `index.json`"): a reader counts a decision from its time, and only this
// check bounds it. An index.json with no `at` that parses allows no time. A check with no
// index.json, and a time that does not parse, such as `pending`, get no finding here.
function newQuestion(run, which, question, ours) {
  run.did('new states');
  const decided = isObject(question.decision);
  const asked = isObject(question.asked) ? question.asked.run : undefined;
  const number = ours();
  if (number !== null && !sameJson(asked, number)) {
    run.find(`Set asked.run of the new ${short(which)} to the run's number, ${number}.\nThe ` +
      `asked.run of ${which} is ${valueText(asked)}.`);
  }
  if ('answer' in question) {
    run.find(`Remove the answer from the new ${short(which)}: only a member answers.\n` +
      `${which} has an answer.`);
  }
  if (question.state === 'open') {
    if ('decision' in question) {
      run.find(`Remove the decision from the new open ${short(which, 24)}, or set its state to ` +
        `decided.\nA new open question has no decision, and ${which} has one.`);
    }
  } else if (question.state === 'decided') {
    if (decided && number !== null && !sameJson(question.decision.run, number)) {
      run.find(`Set decision.run of the new ${short(which)} to the run's number, ${number}.\n` +
        `The decision.run of ${which} is ${valueText(question.decision.run)}.`);
    } else if (decided && number === null && !sameJson(question.decision.run, asked)) {
      run.find(`Set decision.run of the new ${short(which)} to its asked.run.\nThe asked.run ` +
        `of ${which} is ${valueText(asked)}, and its decision.run is ` +
        `${valueText(question.decision.run)}.`);
    }
    const at = decided && typeof question.decision.at === 'string' ? question.decision.at : '';
    const newest = newestAt(run.context.index);
    if (newest !== null && Date.parse(at) > newest.time) {
      run.find(`Set decision.at of the new ${short(which)} to the largest \`at\` of ` +
        `index.json${newest.at === null ? '' : `, ${newest.at}`}.\nThe decision.at of ` +
        `${which} is ${valueText(at)}, ${newest.at === null
          ? 'and index.json has no `at` that is a time' : 'which is later'}.`);
    }
  } else {
    run.find(`Set the state of the new ${short(which)} to open or decided.\nThe state of ` +
      `${which} is ${valueText(question.state)}.`);
  }
}

// keptQuestion compares a question with the same id in the newest questions, version number.
function keptQuestion(run, which, earlier, question, number) {
  run.did('kept questions');
  const was = `questions version ${number}`;
  keptAnswer(run, which, earlier, question, was);
  // writing-questions (SKILL.md:208-209: "or sets an existing question to `decided`") and
  // writing-questions (SKILL.md:210: "removes, changes or adds a `decision`"): no question that
  // exists becomes decided, and its decision stays as it is, or absent.
  if (question.state === 'decided' && earlier.state !== 'decided') {
    run.find(`Keep the state of ${short(which, 24)}, and decide in a new question.\n${was} has ` +
      `the state ${valueText(earlier.state)} for ${which}, and a question that exists never ` +
      'becomes decided.');
  } else if (!sameJson(question.decision, earlier.decision)) {
    let what = `The decision of ${which} changed.`;
    if (!('decision' in question)) what = `The decision of ${which} is missing.`;
    else if (!('decision' in earlier)) what = `${was} has no decision of ${which}.`;
    run.find(`Keep the decision of ${short(which, 24)} as ${was} has it.\n${what}`);
  }
  // writing-questions (SKILL.md:200-201: "or that has a `decision`, in any state"): a question
  // with a decision keeps its question and options.
  if ('decision' in earlier) {
    for (const key of ['question', 'options']) {
      if (!sameJson(question[key], earlier[key])) {
        run.find(`Keep the ${key} of ${short(which, 24)} as ${was} has it.\nA question with a ` +
          `decision keeps its question and options, and ${which} has a decision.`);
      }
    }
  }
  // writing-questions (SKILL.md:202: "changes the `context` of a question that stays answered"):
  // a question that stays answered, or stays decided, keeps its context.
  if ((earlier.state === 'answered' || earlier.state === 'decided') &&
    question.state === earlier.state && !sameJson(question.context, earlier.context)) {
    run.find(`Keep the context of ${short(which, 24)} as ${was} has it.\nA question that stays ` +
      `${earlier.state} keeps its context, and ${which} stays ${earlier.state}.`);
  }
}

// keptAnswer checks that question keeps the answer, the answered state and the history of
// earlier, as was has them:
// writing-questions (SKILL.md:131-132: "Never add or change an `answer`"). Only a member
// answers. What a person answered is never brought back as a question (1220.1), so a reopen,
// which removes the answer and adds it to history, is refused: the run asks a new question
// that follows the answered one.
function keptAnswer(run, which, earlier, question, was) {
  const who = short(which, 20);
  if ('answer' in question) {
    if (!('answer' in earlier)) {
      run.find(`Remove the answer from ${who}: only a member answers.\n${was} has no answer ` +
        `of ${which}.`);
    } else if (!sameJson(question.answer, earlier.answer)) {
      run.find(`Keep the answer of ${who} as ${was} has it: only a member answers.\nThe answer ` +
        `of ${which} changed.`);
    }
  }
  if (earlier.state === 'answered' && (question.state !== 'answered' || !('answer' in question))) {
    run.find(`Keep ${short(which, 24)} answered, with its answer, as ${was} has it.\nA ` +
      'question that a person answered is never asked again: ask a new question that follows ' +
      'it.');
  }
  if (!sameJson(question.history, earlier.history)) {
    run.find(`Keep the history of ${short(which, 24)} as ${was} has it.\nThe history of ` +
      `${which} changed.`);
  }
}

module.exports = {
  type: 'questions',
  main: 'questions.json',
  words: 'questions',
  reviewer: 'questions-reviewer',
  check: questionsCheck,
  // A question is written to the member who answers it, so replyCheck of
  // lib/reply-phrases.cjs skips the type.
  replies: true,
};
