// The check of the type demo-scenarios, as writing-demo-scenarios lists its rules.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { SCHEMAS } = require('../lib/template.cjs');

module.exports = (lib) => {
  const {
    blank, criterionMap, firstFilled, idHistory, lines, markdownText, quote, REMOVED, same,
    schema, sections, short, table,
  } = lib;

  const STEP_COLUMNS = ['Step', 'Action', 'What the viewer sees', 'Screen'];

  // idOf returns an id as the first line of a finding shows it: up to 24 characters, else its
  // start and its end. A heading may have any number of digits, and a Shows: line any text.
  const idOf = (id) => short(id, 24);
  // whole returns a later line with each id that idOf shortens, and nothing for an id that
  // the first line shows whole.
  const whole = (...ids) => ids.filter((id) => idOf(id) !== id)
    .map((id) => `\nThe whole id is ${id}.`).join('');

  // scenarios reads demo-scenarios.md: one entry per ### heading. intro is the text of the line
  // Intro:, '' for none, and lines has the lines without it: a version from before the line
  // reads the same.
  function scenarios(text) {
    return sections(lines(text), 3)
      .slice(1)
      .map((part) => {
        const heading = /^scenario-(\d+): (.+)$/.exec(part.title);
        const isIntro = (line) => !line.fenced && line.text.startsWith('Intro:');
        const intro = part.lines.find(isIntro);
        const rest = part.lines.filter((line) => !isIntro(line));
        const filled = rest.filter((line) => !blank(line));
        const shows = filled.find((line) => line.text.startsWith('Shows:'));
        return {
          heading: part.title,
          id: heading ? `scenario-${heading[1]}` : null,
          title: heading ? heading[2].trim() : null,
          intro: intro ? intro.text.slice('Intro:'.length).trim() : '',
          lines: rest,
          removed: filled.length === 1 && REMOVED.test(filled[0].text.trim()),
          marked: filled.some((line) => line.text.trim().startsWith('Removed')),
          shows: shows ? idList(shows.text.slice('Shows:'.length)) : [],
        };
      });
  }

  // lengths checks the Action and What the viewer sees of each row of the step table of the
  // scenario id: the demo script has them word for word, in the lengths that its schema allows.
  function lengths(run, id, rows) {
    const { title, expected } = schema.load(SCHEMAS, 'demo-script').schema.$defs.step.properties;
    rows.forEach(([, action = '', sees = ''], at) => {
      for (const [name, text, most] of [[STEP_COLUMNS[1], action, title.maxLength],
        [STEP_COLUMNS[2], sees, expected.maxLength]]) {
        const count = [...text].length;
        if (count > most) {
          run.find(`Cut the cell "${name}" of step ${at + 1} of ${idOf(id)} to at most ${most} ` +
            `characters.\nIt has ${count}.${whole(id)}`);
        }
      }
    });
  }

  // unchanged reports whether the newest version has scenario with no intro and the same text,
  // its Screens, the line Evidence: that nothing reads and the blank lines aside: a change from a
  // person's feedback keeps every other scenario, and fixes only a stale Screen or drops that
  // line there. A scenario that had an intro and lost it is changed.
  function unchanged(previous, scenario) {
    const text = (one) => [one.title, ...one.lines.filter((line) => !blank(line) &&
      (line.fenced || !line.text.startsWith('Evidence:'))).map((line) => line.text
      .replace(/^(\|.*\|)[^|]*\|\s*$/, '$1'))].join('\n');
    return Boolean(previous) && scenarios(previous.text)
      .some((one) => one.id === scenario.id && !one.intro && text(one) === text(scenario));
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
    // A plain pull fetches one version, so the line names the newest older one that is missing.
    const lacked = run.context.counts('demo-scenarios', previous.name).map((one) => one.number)
      .filter((number) => number < previous.number && !fs.existsSync(path.join(run.context.store,
        'demo-scenarios', previous.name, `v${number}`))).sort((a, b) => b - a)[0];
    run.find((lacked === undefined ? 'Pull the artifacts again, with the last version of ' +
      'demo-scenarios that has scenarios.' : 'Run `qory artifact pull demo-scenarios --version ' +
      `${lacked}\`, then check again.`) +
      `\nVersion ${previous.number} is empty, and its note lists no scenario id.`);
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
  // checking-demo-scenarios (SKILL.md:33-34: "each step's Screen is a screen id") lists.
  function screens(run, id, rows, mockup) {
    rows.forEach((row, at) => {
      const screen = (row[3] || '').replace(/`/g, '').trim();
      if (mockup.ids.includes(screen)) return;
      run.find(`Set the Screen of step ${at + 1} of ${idOf(id)} to a screen id of the mockup.\n` +
        `The Screen is ${quote(screen)}. Version ${mockup.number} of the mockup has the ` +
        `screens ${mockup.ids.join(', ')}.${whole(id)}`);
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
    // writing-demo-scenarios (SKILL.md:81-82: "no summary, no heading and no blank line"): a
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
    // What a program reads of each scenario: its heading, its step table of at most 8 rows
    // (the steps of its demo script), its Shows: line and its Intro: line, or only its reason
    // when removed.
    const all = scenarios(md);
    run.did('scenarios');
    run.did('ids in steps');
    const mockup = mockupScreens(run.context);
    if (mockup) run.did('mockup screens');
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
      const start = firstFilled(scenario.lines);
      const found = table(scenario.lines, firstFilled(scenario.lines, start + 1));
      if (!found || !same(found.header, STEP_COLUMNS)) {
        run.find(`Put a step table after the starting state of ${name}.\nThe step table has ` +
          `the columns ${STEP_COLUMNS.join(', ')}.${full}`);
      }
      if (!scenario.lines.some((line) => line.text.startsWith('Shows:'))) {
        run.find(`Put one line "Shows: <ac-N>, ..." right after the table of ${name}.${full}`);
      } else if (scenario.shows.length === 0) {
        run.find(`List at least one ac-N on the Shows: line of ${name}.${full}`);
      }
      if (!scenario.intro && !unchanged(previous, scenario)) {
        run.find(`Add the line "Intro: <what the viewer sees next>" under the heading of ` +
          `${name}.${full}`);
      }
      if (mockup && found && same(found.header, STEP_COLUMNS)) {
        screens(run, scenario.id, found.rows, mockup);
      }
      if (found && same(found.header, STEP_COLUMNS)) lengths(run, scenario.id, found.rows);
      if (found && found.rows.length > 8) {
        run.find(`Cut ${name} to 8 steps: it has ${found.rows.length}.${full}`);
      }
    }
    if (all.length && all.every((scenario) => scenario.id && scenario.removed) && !planned(run)) {
      run.find(previous && previous.text === '' ? EMPTY_AGAIN(previous.number)
        : 'Write demo-scenarios.md with 0 bytes and report a version note: every scenario in it ' +
          'is removed.');
    }
    plannedDemos(run, all.filter((scenario) => scenario.id && !scenario.removed));
    // writing-demo-scenarios (SKILL.md:62-63: "for each id that its note lists"): an empty
    // newest version has its ids in its note, each removed.
    let history = previous && { number: previous.number, items: scenarios(previous.text) };
    if (previous && previous.text === '') history = emptyHistory(run, previous);
    idHistory(run, 'demo-scenarios.md', 'scenario', all, history);
    // artifact-text (SKILL.md:13-14: "Use no image in Markdown"): no image, and
    // writing-demo-scenarios allows none.
    markdownText(run, 'demo-scenarios.md', md);
  }

  // plannedDemos checks open, the scenarios that are not removed, against the criteria.
  function plannedDemos(run, open) {
    // writing-demo-scenarios (SKILL.md:38-39, 45: "with the title of the criteria's") and
    // writing-specs (SKILL.md:50-51: "The demo scenario with that title shows the criterion"):
    // each Demo: <title> is on the Shows: line of the one scenario with that title, and each ac-N
    // on a Shows: line is planned so, or as Person, which any scenario may show. Only
    // checking-demo-scenarios (SKILL.md:35: "line of the scenario with that title")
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
        if (!criterion || criterion.removed || (criterion.check !== `Demo: ${scenario.title}` &&
          criterion.check !== 'Person')) {
          run.find(`Remove ${idOf(id)} from the Shows: line of ${idOf(scenario.id)}.\nThe ` +
            `criteria do not plan ${id} as "Demo: ${scenario.title}" or as Person.` +
            whole(scenario.id));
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

  return {
    scenarios,
    stepRows,
    mockupScreens,
    type: {
      type: 'demo-scenarios',
      main: 'demo-scenarios.md',
      words: 'demo scenarios',
      plural: true,
      reviewer: ['scenario-reviewer'],
      // Its check reads the version that Context.history reads, which end --offline needs.
      history: true,
      check: demoScenarios,
    },
  };
};
