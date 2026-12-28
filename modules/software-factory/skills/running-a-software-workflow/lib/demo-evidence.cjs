// The demo evidence that judges a criterion with the check `Demo: <title>`, and that shows one
// with the check Person, and on the fast track the pictures of the changed pages (byPages):
// matrix in the session, and the push check of verification outside it, judge alike. Only the
// newest
// demo-evidence version of a scenario counts, and only when a Record demos session pushed it;
// matrix never falls back to an older version. A film or pictures count only when the
// evidence's media version is in index.json, counts (neither withdrawn nor cancelled), and a
// Record demos session pushed it. Qory Apiary records the workflow of the session that pushed
// each version as writer.workflow (docs/contract/run-api.md of Qory Apiary, "GET artifacts").
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { PAGE_PICTURE, PAGES_NAME, plainName } = require('./page-names.cjs');

module.exports = (lib) => {
  const { Missing, cleanLine, cut, isObject, parseJson, withoutMachine } = lib;

  // The workflow whose sessions push the demo evidence that counts.
  const RECORD_DEMOS = 'record-demos';
  // The type of the media version by the evidence that was stored.
  const MEDIA = { film: 'demo-video', pictures: 'screenshot' };
  // The name of the demo-video with the one film of all scenarios, FILM.mp4. Evidence from
  // before that film has a film or pictures named after its scenario.
  const FILM = 'demo';

  // recorded reports whether version, an entry of index.json, was pushed by a Record demos
  // session.
  const recorded = (version) => isObject(version.writer) && version.writer.kind === 'run' &&
    version.writer.workflow === RECORD_DEMOS;

  // counted returns the entry of index.json of the newest version of type and name that
  // counts, or null for none.
  function counted(context, type, name) {
    const number = context.counted(type, name);
    return number === null ? null
      : context.counts(type, name).find((one) => one.number === number);
  }

  // demosOf returns the newest demo-evidence of each scenario in the store, as { scenario,
  // data, version }, with version its entry of index.json, in the order of the scenario
  // names. A scenario that index.json does not list, or that has no version that counts, has
  // none. A pull gives a type with no version no folder, so only a store with no such folder
  // has no evidence; a folder that cannot be read stops the caller.
  function demosOf(context) {
    let names = [];
    try {
      names = fs.readdirSync(path.join(context.store, 'demo-evidence'));
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw new Missing('Run `qory artifact pull demo-evidence`, then matrix again.\nThe ' +
        `folder demo-evidence of the pulled artifacts cannot be read: ${error.code}.`);
    }
    return names.filter((name) => /^scenario-[1-9][0-9]?$/.test(name)).sort().flatMap((name) => {
      const version = counted(context, 'demo-evidence', name);
      if (!version) return [];
      const found = lib.newestNamed(context, 'demo-evidence', name, `${name}.json`);
      const data = found ? parseJson(found.text, `demo-evidence ${name}`) : null;
      return isObject(data) ? [{ scenario: name, data, version }] : [];
    });
  }

  // failedSteps returns the failed steps of data, a demo evidence, and failedStep the first of
  // them, or undefined.
  const failedSteps = (data) => (Array.isArray(data.steps) ? data.steps : [])
    .filter((one) => isObject(one) && one.verdict === 'failed');
  const failedStep = (data) => failedSteps(data)[0];

  // failedStart returns the start of the sentence for the failed demo of data, up to its step.
  function failedStart(data) {
    const step = failedStep(data);
    return `The demo "${cleanLine(data.title)}" failed${step ? ` in step ${step.step}` : ''}`;
  }

  // failedText returns the sentence for a demo that failed, such as "The demo "Read the new
  // hours" failed in step 2: The page shows no hours, and the step expects 8:00 to 20:00." The
  // member reads it in the row of the matrix. It has the title, the step and the finding of that
  // step, as one plain line, cut after a word only at most characters, by default the bound of the
  // schema. The cause of the evidence is for Build, so the sentence leaves it out (verbs/demo.cjs
  // prints it). Each path in the finding is without the folder of the machine, which check
  // verification refuses.
  function failedText(context, { data }, most = 2000) {
    const step = failedStep(data);
    const finding = step && typeof step.finding === 'string'
      ? withoutMachine(context.machine, cleanLine(step.finding)).replace(/[\s.]+$/, '') : '';
    const text = `${failedStart(data)}${finding ? `: ${finding}` : ''}.`;
    const bounded = cut(text, most);
    return bounded === text ? text : bounded.replace(/\s+\S*\.\.\.$/, '...');
  }

  // failedScenarios returns failed_scenarios of the verification: { scenario, cause } of each
  // scenario whose newest demo-evidence a Record demos session pushed, is of commit and has a
  // verdict other than passed, also one that no criterion rests on. The cause is the sentence
  // of failedText.
  const failedScenarios = (context, commit) => demosOf(context)
    .filter((one) => recorded(one.version) && one.data.commit === commit &&
      one.data.verdict !== 'passed')
    .map((one) => ({ scenario: one.scenario, cause: failedText(context, one) }));

  // evidenceFiles returns { name, file } of each scenario, by its number: of each live one of the
  // approved demo scenarios and each with demo evidence. file is the absolute path of its
  // newest demo-evidence when a Record demos session pushed it and it is of commit, else null.
  function evidenceFiles(context, commit) {
    const version = lib.approved(context, 'demo-scenarios', 'demo-scenarios.md',
      { accepted: true });
    const files = new Map((version ? lib.scenarios(version.text) : [])
      .filter((one) => one.id && !one.removed).map((one) => [one.id, null]));
    for (const one of demosOf(context)) {
      files.set(one.scenario, recorded(one.version) && one.data.commit === commit
        ? path.resolve(context.store, 'demo-evidence', one.scenario, `v${one.version.number}`,
          `${one.scenario}.json`) : null);
    }
    const number = (name) => Number(name.split('-')[1]);
    return [...files].map(([name, file]) => ({ name, file }))
      .sort((a, b) => number(a.name) - number(b.name));
  }

  // shows reports whether the media of one, an entry of demosOf, is a version of the type that
  // its evidence names, named FILM or after its scenario, that counts in index.json and that a
  // Record demos session pushed.
  function shows(context, { scenario, data }) {
    const { media } = data;
    if (!isObject(media) || media.type !== MEDIA[data.evidence] ||
      ![FILM, scenario].includes(media.name)) {
      return false;
    }
    const version = context.counts(media.type, media.name)
      .find((one) => one.number === media.version);
    return Boolean(version) && recorded(version);
  }

  // momentOf returns the start of step number of data in the film of all scenarios, or with no
  // such start that of the scenario's screen, in seconds with one decimal. It rounds up, so
  // that a link never lands on the step before.
  function momentOf(data, number) {
    const step = data.steps.find((one) => isObject(one) && one.step === number);
    const start = step && Array.isArray(step.frames) &&
      step.frames.find((one) => isObject(one) && one.at === 'start');
    return Math.ceil((start ? start.time_ms : data.start_ms || 0) / 100) / 10;
  }

  // shownIn returns the steps of data that show the criterion id, as demo-reviewer named them, or
  // [] when it named none.
  const shownIn = (data, id) => (Array.isArray(data.shows) ? data.shows : [])
    .filter((one) => isObject(one) && one.criterion === id && one.step !== undefined)
    .map((one) => one.step);

  // standInsOf returns the systems that a stand-in replaces in one of the steps numbers of data,
  // or in any step when numbers is empty.
  const standInsOf = (data, numbers) => (data.stand_ins || [])
    .filter(({ steps }) => !numbers.length || steps.some((step) => numbers.includes(step)))
    .map(({ system }) => system);

  // proofOf returns the proof of one, an entry of demosOf whose media shows, as the verification
  // row has it: the film of all scenarios at the start of each of the steps numbers, or of the
  // scenario when numbers is empty; or for evidence from before that film, the film of the
  // scenario or the picture of the last step.
  function proofOf({ scenario, data }, numbers) {
    if (data.evidence === 'film') {
      return data.media.name === FILM
        ? (numbers.length ? numbers : [undefined]).map((number) => (
          { type: MEDIA.film, file: `${FILM}.mp4`, at: momentOf(data, number) }))
        : [{ type: MEDIA.film, file: `${scenario}.mp4` }];
    }
    const step = data.steps.filter(isObject).at(-1);
    const file = step && `${scenario}-step-${step.step}.png`;
    const reached = step && Array.isArray(step.frames) && step.frames.some((one) =>
      isObject(one) && one.at === 'reached' && one.file === file);
    return reached ? [{ type: MEDIA.pictures, file }] : [];
  }

  // byDemo returns { state, text, proof, standIns } of the criterion id with the check `Demo:
  // <title>` from the demo-evidence of the scenario with that title on commit, or { reason }
  // when that evidence cannot prove it: a fault of the run, which no Build round fixes. A met
  // state has proof, of the steps that show the criterion, the systems that a stand-in replaces
  // there, and no text. A scenario that failed has no proof, as no film shows it.
  function byDemo(context, id, title, commit) {
    const found = demosOf(context).filter((one) => one.data.title === title);
    if (!found.length) return { reason: 'The run has no demo evidence of its scenario.' };
    const foreign = found.find((one) => !recorded(one.version));
    if (foreign) {
      return { reason: `The demo of ${foreign.scenario} is not from Record demos.` };
    }
    const bad = found.find((one) => one.data.commit !== commit);
    if (bad) {
      return { reason: `The demo evidence of ${bad.scenario} is of another commit than the ` +
        'verified one.' };
    }
    const failed = found.find((one) => one.data.verdict !== 'passed');
    if (failed) return { state: 'not_met', text: failedText(context, failed), proof: [] };
    const shown = found.find((one) => MEDIA[one.data.evidence]);
    if (!shown) {
      return { reason: `The demo of ${found[0].scenario} passed with no film and no pictures.` };
    }
    const film = shown.data.evidence === 'film';
    const proof = shows(context, shown) ? proofOf(shown, shownIn(shown.data, id)) : [];
    if (!proof.length) {
      return { reason: `The demo of ${shown.scenario} has no ${film ? 'film' : 'pictures'} ` +
        'from Record demos.' };
    }
    return { state: 'met', proof, standIns: standInsOf(shown.data, shownIn(shown.data, id)) };
  }

  // The evidence of a criterion with the check Person that no film or picture shows.
  const UNSHOWN = 'No picture or film shows it.';

  // picturesOf returns the proof of each step of one, an entry of demosOf, whose picture film
  // took when the step was reached, in the order of the steps.
  const picturesOf = ({ scenario, data }) => data.steps.filter(isObject).flatMap((step) => {
    const file = `${scenario}-step-${step.step}.png`;
    const reached = Array.isArray(step.frames) && step.frames.some((one) => isObject(one) &&
      one.at === 'reached' && one.file === file);
    return reached ? [{ type: MEDIA.pictures, file }] : [];
  });

  // forPerson returns { state: 'person', proof } of the criterion id, which has the check
  // Person: the film at the steps that show it, else each reached picture, of each scenario with
  // id on its Shows: line in the version of the demo scenarios that a member approved, from its
  // newest demo-evidence that a Record demos session pushed on commit and whose media shows,
  // in the order of the film. With none, it returns the text UNSHOWN and no
  // proof. A member judges the criterion, so no evidence makes it a fault.
  function forPerson(context, id, commit) {
    const version = lib.approved(context, 'demo-scenarios', 'demo-scenarios.md',
      { accepted: true });
    const shown = new Set((version ? lib.scenarios(version.text) : [])
      .filter((one) => one.id && !one.removed && one.shows.includes(id)).map((one) => one.id));
    const proof = demosOf(context).filter((one) => shown.has(one.scenario) &&
      recorded(one.version) && one.data.commit === commit && MEDIA[one.data.evidence] &&
      shows(context, one))
      .flatMap((one) => (one.data.evidence === 'film'
        ? proofOf(one, shownIn(one.data, id)) : picturesOf(one)))
      .sort((a, b) => (a.at || 0) - (b.at || 0));
    return proof.length ? { state: 'person', proof } : { state: 'person', text: UNSHOWN };
  }

  // The Build workflow of the fast track, whose steps take the pictures of the changed pages,
  // and the evidence with no such picture.
  const FAST_BUILD = 'implement-fast-track';
  const NO_PICTURE = 'No picture shows it.';

  // stepsOf returns the rows of the newest build ledger in ledger, a Context or null.
  function stepsOf(ledger) {
    const newest = ledger ? ledger.newest('build-ledger', 'build-ledger.json') : null;
    const data = newest ? parseJson(newest.text, `build-ledger version ${newest.number}`) : null;
    return isObject(data) && Array.isArray(data.steps) ? data.steps.filter(isObject) : [];
  }

  // pushedPages returns the entries of pushed of step, a row of the build ledger, that are
  // pictures of the changed pages.
  const pushedPages = (step) => (Array.isArray(step.pushed) ? step.pushed : []).filter((one) =>
    isObject(one) && one.type === 'screenshot' && PAGES_NAME.test(one.name));

  // storedPages returns { name, version, files } of each screenshot artifact with pictures of
  // pages that context lists: its newest version that counts, and the names of its pictures.
  function storedPages(context) {
    const listed = context.index ? context.index.artifacts : [];
    return listed.filter((one) => isObject(one) && one.type === 'screenshot' &&
      PAGES_NAME.test(one.name)).flatMap(({ name }) => {
      const version = counted(context, 'screenshot', name);
      return version ? [{ name, version, files: (version.files || []).filter(isObject)
        .map((one) => one.filename).filter((file) => PAGE_PICTURE.test(file)) }] : [];
    });
  }

  // currentPages returns the entries of storedPages that show the change as it is: with steps,
  // the rows of the build ledger, those stored after the newest done step that made a commit, in
  // its folder or in one of its folder_bases, ended, and those that this step pushed, as the
  // fast track commits after its pictures. pages, the name from before each page had its own
  // artifact, names no page, so it never counts.
  function currentPages(context, steps) {
    const ended = (one) => Date.parse(one.ended_at);
    const committed = (one) => (one.commit && one.commit !== one.base) ||
      (one.folder_bases || []).length > 0;
    const last = steps.filter((one) => one.state === 'done' && committed(one))
      .reduce((a, b) => (a && ended(a) > ended(b) ? a : b), null);
    return storedPages(context).filter(({ name, version }) => name !== 'pages' && (!last ||
      Date.parse(version.at) >= ended(last) || pushedPages(last).some((one) =>
      one.name === name && one.version === version.number)));
  }

  // byPages returns { state, proof } of a criterion with the check `Demo: <title>` on the fast
  // track, which records no demo: met with the pictures of the changed pages that the newest done
  // step of implement-fast-track with commit that lists some under pushed in ledger, the build
  // ledger as Context, names, each when its version is the newest that counts and that step's run
  // pushed it. A later step of commit with no pictures, such as a session with no commit, keeps
  // them. Else not_met with NO_PICTURE: a change with no picture goes back to Build. context has
  // index.json, which lists the files of each version.
  function byPages(context, ledger, commit) {
    const step = stepsOf(ledger).filter((one) => one.workflow === FAST_BUILD &&
      one.state === 'done' && one.commit === commit && pushedPages(one).length).pop();
    const proof = !step ? [] : storedPages(context).filter(({ name, version }) => {
      const writer = isObject(version.writer) ? version.writer : {};
      return pushedPages(step).some((one) => one.name === name &&
        one.version === version.number) && writer.kind === 'run' &&
        writer.workflow === FAST_BUILD && writer.run_id === step.run;
    }).flatMap(({ files }) => files.map((file) => ({ type: MEDIA.pictures, file })));
    return proof.length ? { state: 'met', proof }
      : { state: 'not_met', text: NO_PICTURE, proof: [] };
  }

  // personPages returns { state: 'person', ... } of a criterion with the check Person on the
  // fast track: the pictures of byPages as its proof, or with none the text UNSHOWN.
  function personPages(context, ledger, commit) {
    const got = byPages(context, ledger, commit);
    return got.state === 'met' ? { state: 'person', proof: got.proof }
      : { state: 'person', text: UNSHOWN };
  }

  // pagesIn returns the address paths in text, such as /orders, in their order: each word that
  // starts with /, without the quotes and brackets around it and the full stop after it.
  const pagesIn = (text) => [...String(text || '').matchAll(/(?:^|[\s,(["'`])(\/[^\s,)\]"'`]*)/g)]
    .map((match) => match[1].replace(/[.:;]+$/, '')).filter(Boolean);

  // pagesOf returns the address paths in the title and the text of a criterion. A / alone is
  // a page only as the whole title, as "3 / 4 done" has one too.
  const pagesOf = (one) => (one.check === 'Demo: /' ? ['/'] : [])
    .concat(pagesIn(`${one.check}\n${one.text}`).filter((page) => page !== '/'));

  // reportPages returns the pages of the line Pages: of the report of each of rows, rows of the
  // build ledger, in their order: the address paths, then the names in double quotes, each of a
  // page that a file opens (pageActions of lib/demo-script.cjs).
  const reportPages = (rows) => rows.flatMap((one) => {
    const line = (/^Pages:(.*)$/m.exec(one.report || '') || [])[1] || '';
    return [...pagesIn(line), ...[...line.matchAll(/"([^"]*)"/g)]
      .filter(([, name]) => !name.startsWith('/')).map(([, name]) => plainName(name))]
      .filter(Boolean);
  });

  // noPictures returns { page, why } of each line "No picture: <page>: <why>" of the report of
  // each of rows, in their order, each page once and without those of paths. why is one line with
  // no full stop, empty for a line that gives none.
  const noPictures = (rows, paths) => rows.flatMap((one) =>
    [...String(one.report || '').matchAll(/^No picture: (.+?)(?:: (.+))?$/gm)])
    .map(([, page, why = '']) => ({ page: page.startsWith('/') ? page : plainName(page),
      why: cut(cleanLine(why), 150).replace(/[.;]+$/, '') }))
    .filter(({ page }, at, all) => page && !/^none$/i.test(page) && !paths.includes(page) &&
      all.findIndex((one) => one.page === page) === at);

  // pagesDue returns { shown, due, paths, without } for live, the live approved criteria on the
  // fast track. shown is each criterion with the check Demo or Person. due is shown when it needs
  // new pictures, else empty: when byPages finds none for commit, with commit null, for a change
  // that no commit has yet, or when findings, the open findings of readRound of
  // lib/report-build.cjs, have one of verification-reviewer or on a criterion of shown, and
  // another run than run took the pictures. The pictures show all criteria together, so one
  // finding makes them all due. paths is the pages to film that inside takes, a function of a
  // path, each once, the criteria's pages first: a criterion names its page in words, so its
  // address is the one in the title or the text of the criterion, then those of the line Pages:
  // of the developer's reports of the steps small-change, which build the change that the
  // criteria rest on. The pages of the steps of the points come after them.
  // Of each, the newest report comes first, as a later one corrects an address. report is the
  // report of the running step, or null, and heads is as standing of lib/feedback.cjs takes it.
  // With no criterion in shown, paths has the pages of the reports, newest first. without is what
  // noPictures returns for those reports.
  function pagesDue(context, ledger, { live, commit, report, heads, findings, run, inside }) {
    const shown = live.filter((one) => one.check === 'Person' || /^Demo: /.test(one.check));
    const again = findings.some(({ source }) => (source.kind === 'criterion'
      ? shown.some((one) => one.id === source.name)
      : source.kind === 'reviewer' && source.name === 'verification-reviewer')) &&
      !storedPages(context).some(({ version }) => isObject(version.writer) &&
        version.writer.run_id === run);
    const met = commit !== null && byPages(context, ledger, commit).state === 'met';
    const steps = lib.standing(stepsOf(ledger), heads)
      .filter((one) => one.workflow === FAST_BUILD);
    const running = steps.findLast((one) => one.state === 'running');
    const rows = steps.filter((one) => one.state === 'done').reverse();
    if (report !== null) rows.unshift({ id: running ? running.id : null, report });
    const change = (one) => one.id === 'small-change';
    const ordered = shown.length ? [...rows.filter(change), ...rows.filter((one) => !change(one))]
      : rows;
    const paths = [...new Set([...shown.flatMap(pagesOf), ...reportPages(ordered)])].filter(inside);
    return { shown, due: met && !again ? [] : shown, paths, without: noPictures(ordered, paths) };
  }

  // screenPages returns the paths of the pages that inside takes, for the screen reviewers of the
  // standard track. The pages of the developer's reports of the built rows of steps come first,
  // the newest first, then those that the steps of scripts, the demo scripts, open, as a script
  // often opens the start page. heads is what headsOf of lib/start.cjs returns.
  function screenPages(steps, heads, scripts, inside) {
    const opens = scripts.flatMap((one) => one.steps).flatMap((step) => step.actions)
      .filter((action) => action.do === 'open' && action.url.startsWith('/'))
      .map((action) => action.url);
    return [...new Set([...reportPages(lib.builtRows(steps, heads).reverse()), ...opens])]
      .filter(inside);
  }

  return { DEMO_FILM: FILM, MEDIA, RECORD_DEMOS, byDemo, byPages, currentPages, evidenceFiles,
    failedScenarios, failedStart, failedStep, failedSteps, failedText, forPerson, noPictures,
    pagesDue, personPages, pushedPages, reportPages, screenPages, stepsOf, storedPages };
};
