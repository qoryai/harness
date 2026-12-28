// What the push check of demo-script and the verbs demo and preflight share: the comparison of
// a script with its scenario, the schema of a script on the demo surface of the stack, and the
// read of a draft script.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { START_MS, WAITS_MS } = require('./budget.cjs');
const { HOLD_MS } = require('./capture.cjs');
const { ACTION_MS, variablesOf, within } = require('./replay.cjs');
const { SCHEMAS } = require('./template.cjs');

// The folder of the artifact folder with the actions of the demo author and the demo script
// that demo write builds. It is no artifact: nothing in it is pushed unless the session pushes
// the script.
const FOLDER = '.demo';
// The most corrections of a demo script in one run.
const MOST_CORRECTIONS = 2;
// The fix and the cause of a stack with no demo surface.
const NO_SURFACE = 'Add a module that films demos, such as browser-screens, to the harness.';
const NO_SURFACE_CAUSE = 'No module of the composed harness has demo_surface in its ' +
  'surface-rules.json.';

module.exports = (lib) => {
  const { MAX_BYTES, Missing, isObject, parseJson, readFile, schema, short, stepRows } = lib;

  // surfaceOf returns the demo surface of the harness of plugin, as readDemoSurface of core
  // reads it for verb, or throws the Missing of a stack with none.
  function surfaceOf(plugin, verb) {
    const surface = plugin ? lib.readDemoSurface(plugin, verb) : null;
    if (!surface) throw new Missing(NO_SURFACE, [NO_SURFACE_CAUSE]);
    return surface;
  }

  // scriptSchema returns the schema of a demo script on the demo surface of the harness of
  // plugin, as schema.load returns one: schemas/demo-script.schema.json with its $defs/action
  // set to the schema of one action that the surface names, whose $defs join those of the
  // script.
  function scriptSchema(plugin, verb) {
    const surface = surfaceOf(plugin, verb);
    const script = schema.load(SCHEMAS, 'demo-script');
    const actions = schema.load(path.dirname(surface.scriptSchema),
      path.basename(surface.scriptSchema, '.schema.json'));
    const action = { ...actions.schema };
    const defs = action.$defs || {};
    delete action.$defs;
    delete action.$schema;
    const whole = { ...script.schema, $defs: { ...script.schema.$defs, ...defs, action } };
    return { file: script.file, schema: whole, patterns: schema.compile(whole, script.file) };
  }

  // scriptErrors returns the findings of data, the demo script called name, against
  // scriptSchema of plugin, as schema.errors returns them.
  const scriptErrors = (plugin, data, name, verb) =>
    schema.errors(scriptSchema(plugin, verb), data, name);

  // scriptFindings returns the findings of data, the demo script called name, against scenario,
  // the approved scenario of data.scenario: a title, an intro, a step count, a step number,
  // a step title or an expected result that differs from the scenario, compared by exact
  // string, a stand-in with a step that the scenario lacks, and a list of variables that differs
  // from runVariables, in any order. The push check of demo-script and demo check print them.
  function scriptFindings(scenario, data, name) {
    const found = [];
    if (data.title !== scenario.title) {
      found.push(`Set /title of ${name} to the title of ${data.scenario}.\nThat title is ` +
        `${short(scenario.title, 80)}. /title is ${short(data.title, 80)}.`);
    }
    if ((data.intro || '') !== scenario.intro) {
      found.push(scenario.intro
        ? `Set /intro of ${name} to the Intro of ${data.scenario}.\nThat Intro is ` +
          `${short(scenario.intro, 80)}.`
        : `Remove /intro from ${name}.\n${data.scenario} has no Intro.`);
    }
    const rows = stepRows(scenario) || [];
    if (data.steps.length !== rows.length) {
      found.push(`Give ${name} the ${rows.length} steps of ${data.scenario}, in order: it ` +
        `has ${data.steps.length}.`);
    }
    data.steps.forEach((step, place) => {
      const at = `step ${place + 1} of ${name}`;
      if (step.step !== place + 1) {
        found.push(`Number ${at} ${place + 1}: the steps go in the order of the scenario, and ` +
          `it is ${step.step}.`);
      }
      const row = rows[place];
      if (!row) return;
      if (step.title !== row.action) {
        found.push(`Set the title of ${at} to the Action of the scenario.\nThe Action is ` +
          `${short(row.action, 80)}.`);
      }
      if (step.expected !== row.sees) {
        found.push(`Set the expected of ${at} to What the viewer sees of the scenario.\nWhat ` +
          `the viewer sees is ${short(row.sees, 80)}.`);
      }
    });
    const systems = (data.stand_ins || []).map(({ system }) => system);
    for (const system of new Set(systems.filter((one, at) => systems.indexOf(one) !== at))) {
      found.push(`List ${short(system, 60)} once in stand_ins of ${name}, with all its steps.`);
    }
    for (const { system, steps } of data.stand_ins || []) {
      const none = steps.find((step) => step > rows.length);
      if (none) {
        found.push(`Give the stand-in for ${short(system, 60)} in ${name} only steps of ` +
          `${data.scenario}.\nIt has step ${none}, and ${data.scenario} has ${rows.length}.`);
      }
    }
    const wanted = runVariables(data);
    const given = Array.isArray(data.variables) ? data.variables : [];
    if ([...given].sort().join() !== [...wanted].sort().join()) {
      found.push(`Set /variables of ${name} to the variables that its type actions type.\n` +
        `They are ${wanted.length ? wanted.join(', ') : 'none'}. /variables is ` +
        `${given.length ? short(given.join(', '), 200) : 'empty'}.`);
    }
    return [...found, ...waitFindings(data, name)];
  }

  // runVariables returns the run variables that the type actions of data, a demo script, type:
  // AGENT_ and the name of each variable, in the order of the actions, each once.
  const runVariables = (data) => variablesOf([...(data.setup || []),
    ...(data.steps || []).flatMap((step) => step.actions || [])]).map((one) => `AGENT_${one}`);

  // waitFindings returns the findings of the waits of data, the demo script called name, which
  // need no scenario: the waits of the setup, and all the waits with the hold of each step.
  function waitFindings(data, name) {
    const found = [];
    const setupWaits = waitsMs(data.setup);
    if (setupWaits > START_MS) {
      found.push(`Shorten the setup waits in ${name} to at most ${START_MS / 1000} s in total.\n` +
        `They add up to ${Math.ceil(setupWaits / 1000)} s (a wait with no timeout_ms counts ` +
        `${ACTION_MS / 1000} s), and the app start, the sign-in and the browser share ` +
        `${START_MS / 1000} s.`);
    }
    const waits = waitsMs([...data.setup, ...data.steps.flatMap((step) => step.actions)]) +
      data.steps.length * HOLD_MS;
    if (waits > WAITS_MS) {
      found.push(`Shorten the waits in ${name} to at most ${WAITS_MS / 1000} s in total.\n` +
        `They add up to ${Math.ceil(waits / 1000)} s (a wait with no timeout_ms counts ` +
        `${ACTION_MS / 1000} s, and the end of each step ${HOLD_MS / 1000} s), and a demo ` +
        `run has room for ${WAITS_MS / 1000} s of waits.`);
    }
    return found;
  }

  // waitsMs returns the time that the wait actions of actions, of a demo script, take at most:
  // the timeout_ms of each, or ACTION_MS when it sets none.
  // shortcut: the actions other than wait are not counted, which add time only when the page is
  // slow, or a film has a picture before them; count them when a film of a slow app runs past
  // its limit.
  const waitsMs = (actions) => actions.filter((action) => action.do === 'wait')
    .reduce((sum, action) => sum + (action.timeout_ms || ACTION_MS), 0);

  // boundedText returns { text } of file, a regular file of at most MAX_BYTES, or { why }, which
  // is unreadable for a file that is missing, no regular file or cannot be read, and long for
  // a file over MAX_BYTES.
  function boundedText(file) {
    let stat;
    try {
      stat = fs.lstatSync(file);
    } catch {
      return { why: 'unreadable' };
    }
    if (!stat.isFile()) return { why: 'unreadable' };
    if (stat.size > MAX_BYTES) return { why: 'long' };
    try {
      return { text: readFile(file, file) };
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return { why: 'unreadable' };
    }
  }

  // draftScript returns the draft demo script of scenario id in the artifact folder root,
  // .demo/<id>.json, as { text, data }, or null when there is none. A draft that cannot be read,
  // breaks scriptSchema of plugin, or is the script of another scenario throws Missing with
  // the fix.
  function draftScript(root, id, plugin) {
    const shown = path.join(FOLDER, `${id}.json`);
    const got = boundedText(path.join(root, shown));
    if (got.why === 'unreadable' && !fs.existsSync(path.join(root, shown))) return null;
    if (got.why) {
      throw new Missing(`Run demo write ${id} again.\n${shown} is no regular file of at most ` +
        `${MAX_BYTES} bytes.`);
    }
    const data = parseJson(got.text, shown, null);
    const found = scriptErrors(plugin, data, `${id}.json`, 'demo');
    if (found.length || !isObject(data)) {
      throw new Missing(`Run demo write ${id} again.\n${shown} breaks its schema: ` +
        `${found.length ? found[0].split('\n')[0] : 'it is no object'}`);
    }
    if (data.scenario !== id) {
      throw new Missing(`Run demo write ${id} again.\n${shown} is the script of ` +
        `${short(String(data.scenario), 30)}.`);
    }
    return { text: got.text, data };
  }

  // pageActions returns { actions } of the file .demo/pages/<name>.json of the artifact folder
  // root, with which a developer opens the page called name: the open of its address, then its
  // setup, actions in the form of the setup of a demo script. For a file that cannot be read,
  // that has another form or whose address is not under url, the App address or null, it returns
  // { why }.
  function pageActions(root, name, plugin, url) {
    const shown = path.join(FOLDER, 'pages', `${name}.json`);
    const got = boundedText(path.join(root, shown));
    if (got.why) {
      return { why: got.why === 'long' ? `${shown} is longer than ${MAX_BYTES} bytes`
        : `${shown} cannot be read` };
    }
    let data;
    try {
      data = JSON.parse(got.text);
    } catch {
      return { why: `${shown} is no valid JSON` };
    }
    if (!isObject(data) || Object.keys(data).sort().join() !== 'address,setup' ||
      typeof data.address !== 'string' || !data.address.startsWith('/')) {
      return { why: `${shown} needs address, a path that starts with /, and setup, and no other ` +
        'key' };
    }
    const open = { do: 'open', url: data.address };
    const [found] = scriptErrors(plugin, { scenario: 'scenario-1', title: name,
      source: { version: 1 }, setup: data.setup, steps: [{ step: 1, title: name, expected: name,
        actions: [open] }] }, shown, 'film pages');
    if (found) return { why: found.replace(/\s*\n\s*/g, ' ').replace(/\.$/, '') };
    if (url !== null && !within(data.address, url)) {
      return { why: `the address of ${shown} is not under ${url}` };
    }
    return { actions: [open, ...data.setup] };
  }

  // draftScripts returns the data of each draft demo script in the artifact folder root, in the
  // order of the scenarios, as draftScript reads them for plugin.
  function draftScripts(root, plugin) {
    let names;
    try {
      names = fs.readdirSync(path.join(root, FOLDER));
    } catch {
      return [];
    }
    return names.filter((name) => /^scenario-[1-9][0-9]?\.json$/.test(name))
      .map((name) => name.slice(0, -'.json'.length))
      .sort((a, b) => Number(a.split('-')[1]) - Number(b.split('-')[1]))
      .map((id) => draftScript(root, id, plugin))
      .filter(Boolean)
      .map((one) => one.data);
  }

  // doneRows returns one done row for each step id of the script steps of scenario id in ledger,
  // which may be null: script:<id>, script:<id>#2 and so on, the newest pass of an id
  // when it has more, in the order of the ids.
  function doneRows(ledger, id) {
    const rows = new Map();
    for (const row of ledger ? ledger.steps : []) {
      const mine = row.kind === 'script' && row.id.split('#')[0] === `script:${id}`;
      if (row.state === 'done' && mine) rows.set(row.id, row);
    }
    return [...rows.values()].sort((a, b) => Number(a.id.split('#')[1] || 1) -
      Number(b.id.split('#')[1] || 1));
  }

  // spent returns the ids of the corrections in rows, those of doneRows, that the run with the
  // id run made, once they are MOST_CORRECTIONS, or null before that. run is null outside a run,
  // and a row of an old ledger has no run: neither counts.
  function spent(rows, run) {
    const mine = rows.filter((row) => run && row.run === run && row.id.includes('#'));
    return mine.length >= MOST_CORRECTIONS ? mine.map((row) => row.id) : null;
  }

  // defectOf returns the deliverable that row, a done step script:, sends back, or null: its
  // report has the line "Repair: d-<N>" when the frames of the demo showed a defect of the app.
  const defectOf = (row) => (/^Repair: (d-[1-9][0-9]*)$/m.exec(row.report || '') || [])[1] || null;

  // openDefects returns the defects of the app that a demo showed and that no step repaired,
  // each { scenario, deliverable, lines }: lines is the report of the newest done script step of
  // the scenario without its line Repair:. A defect closes only with a newer done script step, or
  // with a later done pass of the deliverable that is on the branch and whose report has the line
  // "Look passed: <scenario>": the frames of the demo passed after it.
  // steps is the rows of the build ledger, and heads what headsOf of lib/start.cjs returns.
  function openDefects(steps, heads) {
    const newest = new Map();
    for (const row of lib.standing(steps, heads)) {
      if (row.kind !== 'script' || row.state !== 'done') continue;
      newest.set(row.id.slice('script:'.length).split('#')[0], row);
    }
    const built = lib.builtRows(steps, heads);
    return [...newest].map(([scenario, row]) => ({ scenario, row, deliverable: defectOf(row) }))
      .filter(({ scenario, row, deliverable }) => deliverable && !built.some((one) =>
        one.id === `deliverable:${deliverable}` && steps.indexOf(one) > steps.indexOf(row) &&
        new RegExp(`^Look passed: ${scenario}\\b`, 'm').test(one.report || '')))
      .map(({ scenario, row, deliverable }) => ({ scenario, deliverable,
        lines: row.report.split(/\r?\n/).filter((line) => line.trim() &&
          !line.startsWith('Repair: ')) }));
  }

  // ledgerOf returns the data of the newest build-ledger version in the store of context, or
  // null when there is none or it is no ledger.
  function ledgerOf(context) {
    const newest = context.newest('build-ledger', 'build-ledger.json');
    if (!newest) return null;
    try {
      const data = JSON.parse(newest.text);
      return isObject(data) && Array.isArray(data.steps) && data.steps.every(isObject)
        ? data : null;
    } catch {
      return null;
    }
  }

  // acceptedScenarios returns the number and the text of the approved demo scenarios, as
  // approved of lib/build.cjs reads them with accepted, or null for none. demo and film
  // call it. In a run it pulls what that read needs, each by number, and reads only
  // the versions that these pulls returned (context.pulled), so a file that an agent wrote in
  // the artifact folder counts for nothing: the index, and then the approved version. A pull
  // that fails exits 3. Outside a run, the artifact folder is the store. The call is in a run
  // when inputs.json of the harness home has qory.run_id (runId of core), whatever
  // QORY_RUN_ID is; verb is the verb of the line for a home that cannot be read.
  // shortcut: it pulls on each call, 2 calls of qory; replace it when a pull takes a
  // list of versions.
  function acceptedScenarios(io, verb = 'demo') {
    const type = 'demo-scenarios';
    const again = 'run the verb';
    const read = (store, pulled) => {
      const context = new lib.Context(store, 'check', io.home);
      context.pulled = pulled;
      return context;
    };
    const accepted = (context) => lib.approved(context, type, `${type}.md`,
      { accepted: true, again });
    if (!lib.runId(io, verb)) return accepted(read(lib.artifactFolder(io), null));
    const pulled = new Set();
    const pull = (kind, number) => {
      const dir = lib.lockReader.pull(io, kind, number, again);
      if (number !== null) pulled.add(`${kind}/main/${number}`);
      return dir;
    };
    let store = pull(type, null);
    const number = lib.approvedNumber(read(store, pulled), type);
    if (number !== null) store = pull(type, number);
    return accepted(read(store, pulled));
  }

  return { DEMO_FOLDER: FOLDER, NO_SURFACE, acceptedScenarios, boundedText, defectOf, doneRows,
    draftScript, draftScripts, ledgerOf, openDefects, pageActions, runVariables,
    scriptErrors, scriptFindings, scriptSchema, spent, surfaceOf, within };
};
