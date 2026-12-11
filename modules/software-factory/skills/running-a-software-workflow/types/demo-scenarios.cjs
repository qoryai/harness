// The check of the type demo-scenarios, as writing-demo-scenarios lists its rules.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

module.exports = (lib) => {
  const {
    bareId, blank, Context, criterionMap, firstFilled, headings, idHistory, lines, markdownText,
    Missing, quote, quoteBoth, REMOVED, same, sections, short, summary, table, topSections,
  } = lib;

  const STEP_COLUMNS = ['Step', 'Action', 'What the viewer sees', 'Screen'];
  // The two Evidence lines: the line sets whether the scenario's demo is a film or a picture
  // of each step.
  const EVIDENCE = ['Evidence: film', 'Evidence: pictures'];
  const EVIDENCE_TEXT = EVIDENCE.map((line) => `"${line}"`).join(' or ');

  // idOf returns an id as the first line of a finding shows it: up to 24 characters, else its
  // start and its end. A heading may have any number of digits, and a Shows: line any text.
  const idOf = (id) => short(id, 24);
  // whole returns a later line with each id that idOf shortens, and nothing for an id that
  // the first line shows whole.
  const whole = (...ids) => ids.filter((id) => idOf(id) !== id)
    .map((id) => `\nThe whole id is ${id}.`).join('');

  // scenarios reads demo-scenarios.md: one entry per ### heading.
  function scenarios(text) {
    return sections(lines(text), 3)
      .slice(1)
      .map((part) => {
        const heading = /^scenario-(\d+): (.+)$/.exec(part.title);
        const filled = part.lines.filter((line) => !blank(line));
        const shows = filled.find((line) => line.text.startsWith('Shows:'));
        return {
          heading: part.title,
          id: heading ? `scenario-${heading[1]}` : null,
          title: heading ? heading[2].trim() : null,
          lines: part.lines,
          removed: filled.length === 1 && REMOVED.test(filled[0].text.trim()),
          marked: filled.some((line) => line.text.trim().startsWith('Removed')),
          shows: shows ? idList(shows.text.slice('Shows:'.length)) : [],
        };
      });
  }

  // evidence checks tail, the lines of scenario id after its Shows: line: a blank line, then
  // one line "Evidence: film" or "Evidence: pictures", and nothing after it, as
  // writing-demo-scenarios (SKILL.md:58: "the last line") lists. Like the Shows: line, the
  // Evidence line starts with no space, and a space at its end does not count.
  function evidence(run, id, tail) {
    const name = idOf(id);
    const filled = tail
      .map((line, at) => ({ text: line.text.trimEnd(), at, line }))
      .filter((entry) => !blank(entry.line));
    const at = filled.findIndex((entry) => entry.text.trim().startsWith('Evidence:'));
    if (at === -1) {
      if (filled.length === 0) {
        run.find(`Add an Evidence line after the Shows: line of ${name}, with a blank line ` +
          `between.\nThe Evidence line is ${EVIDENCE_TEXT}.\n${id} has no Evidence line.`);
      } else {
        run.find(`Put an Evidence line right after the Shows: line of ${name}.\nThe Evidence ` +
          `line is ${EVIDENCE_TEXT}.\n${quote(filled[0].text)} is there.${whole(id)}`);
      }
      return;
    }
    for (const stray of filled.slice(0, at)) {
      run.find(`Remove ${quote(short(stray.text))} from ${name}.\nThe line is ` +
        `${quote(stray.text)}. Only the Evidence line follows the Shows: line.${whole(id)}`);
    }
    for (const extra of filled.slice(at + 1)) {
      run.find(`End ${name} with its Evidence line.\n${quote(extra.text)} comes after the ` +
        `Evidence line.${whole(id)}`);
    }
    const line = filled[at];
    if (/^\s/.test(line.text)) {
      run.find(`Start the Evidence line of ${name} with "Evidence:", with no space before it.` +
        whole(id));
    } else if (!EVIDENCE.includes(line.text)) {
      run.find(`Set the Evidence line of ${name} to ${EVIDENCE_TEXT}.\nThe Evidence line is ` +
        `${quote(line.text)}.${whole(id)}`);
    }
    if (at === 0 && line.at === 0) {
      run.find(`Put a blank line between the Shows: line and the Evidence line of ${name}.\n` +
        `Without the blank line, Markdown shows the two lines as one paragraph.${whole(id)}`);
    }
  }

  function idList(text) {
    return text
      .split(',')
      .map((id) => id.replace(/`/g, '').trim())
      .filter((id) => id !== '');
  }

  // noteIds returns the scenario ids in the note of previous, a version that newest returns,
  // in index.json, in order and each once, and none with no index.json or no note. It reads
  // the artifact of the name whose folder newest read.
  function noteIds(run, previous) {
    const index = run.context.index;
    const artifact = index && index.artifacts.find((one) => one.type === 'demo-scenarios' &&
      (one.name || 'main') === previous.name);
    const version = artifact && artifact.versions.find((one) => one.number === previous.number);
    const note = version && typeof version.note === 'string' ? version.note : '';
    return [...new Set(note.match(/\bscenario-\d{1,9}\b/g) || [])];
  }

  // lastWithScenarios returns { number, ids } of the newest version below previous, of the
  // same name, whose file has a scenario id, or null when the artifact folder has none. It
  // skips a version that index.json marks with `cancelled` set to true, as Context.newest
  // does, because a cancelled run's version counts for nothing. With no index.json, no
  // version is marked, so each version in the artifact folder counts.
  function lastWithScenarios(run, previous) {
    const dir = path.join(run.context.store, 'demo-scenarios', previous.name);
    const skipped = run.context.cancelled('demo-scenarios', previous.name);
    for (let number = previous.number - 1; number >= 1; number -= 1) {
      if (skipped.has(number)) continue;
      let text;
      try {
        text = fs.readFileSync(path.join(dir, `v${number}`, 'demo-scenarios.md'), 'utf8');
      } catch {
        continue;
      }
      const ids = scenarios(text).map((scenario) => scenario.id).filter(Boolean);
      if (ids.length) return { number, ids };
    }
    return null;
  }

  // emptyHistory returns the items of an empty newest version, previous, for idHistory: each id
  // that its note lists, else each id of the last version with scenarios, all removed. With
  // neither, it finds the missing version and returns null.
  function emptyHistory(run, previous) {
    const ids = noteIds(run, previous);
    if (ids.length) {
      return { number: previous.number, items: ids.map((id) => ({ id, removed: true })) };
    }
    const last = lastWithScenarios(run, previous);
    if (last) {
      return { number: last.number, items: last.ids.map((id) => ({ id, removed: true })) };
    }
    run.find('Pull the artifacts again, with the last version of demo-scenarios that has ' +
      `scenarios.\nVersion ${previous.number} is empty, and its note lists no scenario id.`);
    return null;
  }

  // EMPTY_AGAIN is the finding on a draft that would follow an empty newest version with no
  // scenario again.
  const EMPTY_AGAIN = (number) => 'Push no demo-scenarios.md, and report it under Files.\n' +
    'Report it as "- none: no scenario is left, and the newest version is empty".\n' +
    `Version ${number} is empty too.`;

  // mockupScreens returns { number, ids }: the newest version of the mockup in context and the
  // screen ids of its screens.json, or null when the artifact folder has no mockup, as at the
  // push, which reads only acceptance-criteria, or when screens.json lists no screen id.
  function mockupScreens(context) {
    const newest = context.newest('mockup', 'screens.json');
    if (!newest) return null;
    let value;
    try {
      value = JSON.parse(newest.text);
    } catch {
      return null;
    }
    const ids = (value && Array.isArray(value.screens) ? value.screens : [])
      .map((screen) => screen && screen.id).filter((id) => typeof id === 'string');
    return ids.length ? { number: newest.number, ids } : null;
  }

  // screens checks the Screen of each row of the step table of the scenario id against mockup,
  // what mockupScreens returns, as
  // checking-demo-scenarios (SKILL.md:60: "each step's Screen is a screen id") lists.
  function screens(run, id, rows, mockup) {
    rows.forEach((row, at) => {
      const screen = (row[3] || '').replace(/`/g, '').trim();
      if (mockup.ids.includes(screen)) return;
      run.find(`Set the Screen of step ${at + 1} of ${idOf(id)} to a screen id of the mockup.\n` +
        `The Screen is ${quote(screen)}. Version ${mockup.number} of the mockup has the ` +
        `screens ${mockup.ids.join(', ')}.${whole(id)}`);
    });
  }

  // stepIds checks the Action and What the viewer sees of each row of the step table of the
  // scenario id, as types/spec.cjs checks the rules of a spec, and
  // checking-demo-scenarios (SKILL.md:60-61: "no id of an item") lists: no id, such as ac-3,
  // with no words in quotes beside it. The Screen is a screen id. File names, field names and
  // commands are the reviewer's.
  function stepIds(run, id, rows) {
    rows.forEach((row, at) => {
      const found = [row[1] || '', row[2] || '']
        .map((cell) => bareId(cell, { prefixes: lib.itemIds })).find(Boolean);
      if (!found) return;
      run.find(`Remove the id ${short(found, 24)} from step ${at + 1} of ${idOf(id)}.\nA ` +
        `member reads the step: write in words what the id stands for.${whole(id)}`);
    });
  }

  // planned reports whether an open criterion of the newest acceptance criteria is planned as a
  // demo.
  function planned(run) {
    return [...criterionMap(run).values()]
      .some((criterion) => !criterion.removed && criterion.check.startsWith('Demo: '));
  }

  function demoScenarios(run, files) {
    const md = files.get('demo-scenarios.md');
    const previous = run.context.history('demo-scenarios', 'demo-scenarios.md');
    // writing-demo-scenarios (SKILL.md:107-108: "no summary, no heading and no blank line"): a
    // version with no scenario is a file of 0 bytes, with the reasons in the version's note.
    // It replaces a newest version that has scenarios. A criterion planned as a demo still
    // needs its scenario.
    if (md === '') {
      run.did('empty file');
      if (!previous) {
        run.find('Delete demo-scenarios.md and report "- none: no criterion is planned as a ' +
          'demo" under Files.\nNo version of demo-scenarios exists.');
      } else if (previous.text === '') {
        run.find(EMPTY_AGAIN(previous.number));
      }
      plannedDemos(run, []);
      return;
    }
    // A file of only the characters that String.prototype.trim removes, blanks, line breaks
    // and a byte order mark, fails, so that a version with no scenario has one form: a run
    // compares the bytes of its draft with the newest version, and a blank line would push a
    // second empty version that changes nothing. Any other character, such as U+200B, gets the
    // findings of a file with text.
    if (md.trim() === '') {
      run.did('empty file');
      run.find('Write demo-scenarios.md with 0 bytes when no scenario is left.\n' +
        'demo-scenarios.md has only blank characters or a byte order mark.');
      return;
    }
    const list = lines(md);
    // writing-demo-scenarios (SKILL.md:30-63, 69-70: "The file has no Background"):
    // ## Summary only, and each scenario has its heading, starting state, step table of at most 8
    // rows, Shows: line with each ac-N it shows and Evidence line, or only its reason when
    // removed.
    run.did('sections');
    const titles = topSections(run, 'demo-scenarios.md', list).map((part) => part.title);
    if (!same(titles, ['Summary'])) {
      run.find('Give demo-scenarios.md only the section ## Summary.\nIt has ' +
        `${headings(titles)}.`);
    }
    summary(run, 'demo-scenarios.md', md);
    const all = scenarios(md);
    if (all.length === 0) run.find('Add a ### scenario-<N>: <title> heading to demo-scenarios.md.');
    run.did('scenarios');
    run.did('ids in steps');
    const mockup = mockupScreens(run.context);
    if (mockup) run.did('mockup screens');
    let shown = 0;
    for (const scenario of all) {
      const name = scenario.id && idOf(scenario.id);
      const full = scenario.id ? whole(scenario.id) : '';
      if (!scenario.id) {
        run.find(`Write the heading ${quote(short(scenario.heading, 24))} of demo-scenarios.md ` +
          `as ### scenario-<N>: <title>.\nThe heading is ${quote(scenario.heading)}.`);
        continue;
      }
      if (scenario.removed) continue;
      if (scenario.marked) {
        run.find(`Give the removed ${name} only the line "Removed, because <the reason>."${full}`);
        continue;
      }
      shown += 1;
      const start = firstFilled(scenario.lines);
      const first = scenario.lines[start];
      const found = table(scenario.lines, firstFilled(scenario.lines, start + 1));
      const tail = found ? scenario.lines.slice(found.end) : [];
      const shows = tail.findIndex((line) => !blank(line));
      if (!first || !first.text.startsWith('Starting state: ')) {
        run.find(`Start ${name} with a line "Starting state: <the state>".${full}`);
      } else if (!found || !same(found.header, STEP_COLUMNS)) {
        run.find(`Put a step table after the starting state of ${name}.\nThe step table has ` +
          `the columns ${STEP_COLUMNS.join(', ')}.${full}`);
      } else if (shows === -1 || !tail[shows].text.startsWith('Shows:')) {
        run.find(`Put one line "Shows: <ac-N>, ..." right after the table of ${name}.${full}`);
        // With no Shows: line at all, the same round also checks the Evidence line.
        if (!tail.some((line) => line.text.trim().startsWith('Shows:'))) {
          evidence(run, scenario.id, tail);
        }
      } else {
        if (scenario.shows.length === 0) {
          run.find(`List at least one ac-N on the Shows: line of ${name}.${full}`);
        }
        evidence(run, scenario.id, tail.slice(shows + 1));
      }
      if (found && same(found.header, STEP_COLUMNS)) {
        if (mockup) screens(run, scenario.id, found.rows, mockup);
        stepIds(run, scenario.id, found.rows);
      }
      if (found && found.rows.length > 8) {
        run.find(`Cut ${name} to 8 steps: it has ${found.rows.length}.${full}`);
      }
    }
    if (shown > 12) run.find(`Cut demo-scenarios.md to 12 scenarios that are not removed: it has ` +
      `${shown}.`);
    if (all.length && all.every((scenario) => scenario.id && scenario.removed) && !planned(run)) {
      run.find(previous && previous.text === '' ? EMPTY_AGAIN(previous.number)
        : 'Write demo-scenarios.md with 0 bytes and report a version note: every scenario in it ' +
          'is removed.');
    }
    plannedDemos(run, all.filter((scenario) => scenario.id && !scenario.removed));
    // writing-demo-scenarios (SKILL.md:71-73: "for each id that its note lists"): an empty
    // newest version has its ids in its note, each removed.
    let history = previous && { number: previous.number, items: scenarios(previous.text) };
    if (previous && previous.text === '') history = emptyHistory(run, previous);
    idHistory(run, 'demo-scenarios.md', 'scenario', all, history);
    // artifact-text (SKILL.md:14-15: "Use no image in Markdown"): no image, and
    // writing-demo-scenarios allows none. Only
    // checking-demo-scenarios (SKILL.md:65: "the file has no image and no link") lists links: no
    // link.
    markdownText(run, 'demo-scenarios.md', md, { allowLinks: false });
  }

  // plannedDemos checks open, the scenarios that are not removed, against the criteria.
  function plannedDemos(run, open) {
    // writing-demo-scenarios (SKILL.md:50-51, 57: "with the title of the criteria's") and
    // writing-specs (SKILL.md:60-61: "The demo scenario with that title shows the criterion"):
    // each Demo: <title> is on the Shows: line of the one scenario with that title, and each ac-N
    // on a Shows: line is planned so. Only
    // checking-demo-scenarios (SKILL.md:62-63: "line of the scenario with that title")
    // states the match both ways.
    run.did('planned demos');
    const byId = criterionMap(run);
    const byTitle = new Map();
    for (const scenario of open) {
      if (byTitle.has(scenario.title)) {
        run.find(`Give ${idOf(scenario.id)} a title that no other scenario has.\n` +
          `${byTitle.get(scenario.title)} has the title ${quote(scenario.title)} too.` +
          whole(scenario.id));
      } else byTitle.set(scenario.title, scenario.id);
    }
    for (const criterion of byId.values()) {
      if (criterion.removed || !criterion.check.startsWith('Demo: ')) continue;
      const title = criterion.check.slice('Demo: '.length).trim();
      const scenario = open.find((candidate) => candidate.title === title);
      if (!scenario) {
        run.find(`Add a scenario with the title that ${idOf(criterion.id)} plans as its demo.\n` +
          `The title is ${quote(title)}.${whole(criterion.id)}`);
      } else if (!scenario.shows.includes(criterion.id)) {
        run.find(`Add ${idOf(criterion.id)} to the Shows: line of ${idOf(scenario.id)}.\n` +
          `${criterion.id} plans ${scenario.id} as its demo.`);
      }
    }
    for (const scenario of open) {
      for (const id of scenario.shows) {
        const criterion = byId.get(id);
        if (!criterion || criterion.removed || criterion.check !== `Demo: ${scenario.title}`) {
          run.find(`Remove ${idOf(id)} from the Shows: line of ${idOf(scenario.id)}.\nThe ` +
            `criteria do not plan ${id} as "Demo: ${scenario.title}".${whole(scenario.id)}`);
        }
      }
    }
  }

  // stepRows returns the rows of the step table of a scenario that scenarios returns, each
  // { step, action, sees }, or null when the scenario has no such table.
  function stepRows(scenario) {
    const start = firstFilled(scenario.lines);
    const found = table(scenario.lines, firstFilled(scenario.lines, start + 1));
    if (!found || !same(found.header, STEP_COLUMNS)) return null;
    return found.rows.map(([step = '', action = '', sees = '']) => ({ step, action, sees }));
  }

  // NOTE_HEAD is the first two lines of the note of an empty version, as the template of
  // writing-demo-scenarios (SKILL.md:118-122: "No demo scenario is left") gives them.
  const NOTE_HEAD = [
    'No demo scenario is left, so this version of the demo scenarios is empty.',
    'If no acceptance criterion needs a demo, pick Approve. If one does, pick Request changes, ' +
      'choose the acceptance criteria under About, and quote that criterion in the note of ' +
      'Request changes.',
  ];
  const NOTE = '"Version note:"';

  // noteLines checks items, the lines of the list "Version note:" of the scenario writer's
  // report, or null for no such list, against the draft and the newest version in root, the
  // artifact folder, as
  // checking-demo-scenarios (SKILL.md:67-70: "writer's report checks its list") lists: the
  // list only with a draft of 0 bytes after a newest version with scenarios, the two lines of
  // NOTE_HEAD, then one line per scenario of that version, in the order of the ids, each
  // "<id>, "<title>": removed, because <the reason>.", and no backtick. Whether the reason is
  // true stays with the reviewer. It checks nothing when root has no draft or no such version,
  // or when it cannot read them: the check of the draft reports that.
  function noteLines(items, root) {
    if (!root) return [];
    let draft;
    let newest;
    try {
      draft = fs.readFileSync(path.join(root, 'demo-scenarios.md'), 'utf8');
      newest = new Context(root, 'check', null).history('demo-scenarios', 'demo-scenarios.md');
    } catch (error) {
      if (error instanceof Missing || error.code) return [];
      throw error;
    }
    const ids = newest ? scenarios(newest.text).filter((one) => one.id)
      .sort((a, b) => Number(a.id.slice(9)) - Number(b.id.slice(9))) : [];
    if (items === null) {
      return draft === '' && ids.length ? [`Add the list ${NOTE} to the report, as ` +
        `writing-demo-scenarios gives it.\ndemo-scenarios.md is empty, and version ` +
        `${newest.number} of the demo scenarios has scenarios.`] : [];
    }
    if (draft !== '') {
      return [`Leave out the list ${NOTE}: demo-scenarios.md is not empty.\nOnly an empty ` +
        'file has a version note.'];
    }
    if (!ids.length || !items.length || /^none\b/.test(items[0])) return [];
    const findings = [];
    NOTE_HEAD.forEach((head, at) => {
      if (items[at] === head) return;
      const [is, should] = quoteBoth(items[at] || '', head);
      findings.push(`Write line ${at + 1} of ${NOTE} word for word as writing-demo-scenarios ` +
        `gives it.\nLine ${at + 1} is ${is}; writing-demo-scenarios gives ${should}.`);
    });
    ids.forEach((scenario, place) => {
      const at = NOTE_HEAD.length + place;
      const start = `${scenario.id}, "${scenario.title}": removed, because `;
      const item = items[at];
      if (item === undefined) {
        findings.push(`Add line ${at + 1} to ${NOTE}, for ${idOf(scenario.id)}.\nThe line ` +
          `starts ${quote(start)}. Version ${newest.number} of the demo scenarios has ` +
          `${ids.length} scenarios.`);
      } else if (!item.startsWith(start) || item.slice(start.length).trim() === '.') {
        findings.push(`Write line ${at + 1} of ${NOTE} as <id>, "<title>": removed, because ` +
          `<the reason>.\nLine ${at + 1} is the line of ${scenario.id}, which starts ` +
          `${quote(start)}, then the reason.\nThe line is ${quote(item)}.`);
      } else if (!item.endsWith('.')) {
        findings.push(`End line ${at + 1} of ${NOTE} with a full stop.\nThe run joins the ` +
          'lines with one space into a note of one line.');
      }
    });
    if (items.length > NOTE_HEAD.length + ids.length) {
      findings.push(`Cut ${NOTE} to ${NOTE_HEAD.length + ids.length} lines: two lines, then one ` +
        `per scenario of version ${newest.number}.\nThe list has ${items.length} lines.`);
    }
    items.forEach((item, at) => {
      if (item.includes('`')) {
        findings.push(`Remove each backtick from line ${at + 1} of ${NOTE}.\nThe note has no ` +
          'Markdown.');
      }
    });
    return findings;
  }

  return {
    scenarios,
    stepRows,
    mockupScreens,
    // The rule of the list "Version note:" of the scenario writer's report.
    noteRule: { agent: 'scenario-writer', heading: 'Version note:', check: noteLines },
    NOTE_HEAD,
    type: {
      type: 'demo-scenarios',
      main: 'demo-scenarios.md',
      words: 'demo scenarios',
      reviewer: 'scenario-reviewer',
      // Its check reads the version that Context.history reads, which end --offline needs.
      history: true,
      check: demoScenarios,
    },
  };
};
