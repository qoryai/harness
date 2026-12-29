// The check of the type build-report: build-report.md, with the sections of the standard
// track or of the fast track, in order. The fast track has an opening before its first ##
// heading, and the heading of its first section ends with the kind words of the change, or is
// "Checks of the changed files" for a kind whose proof reads only their paths. In
// a session of a run, with the build ledger of the artifact folder, it renders the report
// again from the records (lib/report-build.cjs) and finds each part that differs from the file
// byte for byte: each section of the standard track, and the opening and the sections of the
// fast track, with the kind of ## Track of the approved proposal in qory.start_artifacts of
// --inputs. At push time, outside the session, and in end --offline, it checks the order alone.
//
// shortcut: the check runs no proof of the kind, which runs in the session as checkTrack, so
// in a report of the fast track that went to a member, it compares only ## Not run, the parts
// left out and the pages with no picture: the title and the results of its checks come from
// that proof. Replace when the proof records its result.
//
// A report of the fast track with ## Escalation is that of a session that went to a member.
// The check finds a title and a ### heading that differ from those of the track of
// short-path.json, a section without the line that the run sent no change, and a
// ### heading with no line under it. It does not compare the point or the lines under the heading.
'use strict';

module.exports = (lib) => {
  const {
    CHANGED_FILES, CHECKS, Context, NOT_SENT, UNSEEN, checksTitle, cut, escalationTitle,
    gatherReport, headings, lines, markdownText, picturedPages, registryOf, renderFast,
    renderReport, same, sectionTitles, sections, splitReport, whyHeading,
  } = lib;
  const starts = require('../lib/start.cjs')(lib);

  const FILE = 'build-report.md';
  // The sections of the standard track (FULL), and those of the fast track (SHORT). After them
  // come, each only with an item, on the standard track NOT_FINISHED, then the parts left out
  // (LEFT) and the pages with no picture (UNSEEN).
  const FULL = ['Summary', 'Steps', 'Review rounds', 'Replies', 'Checks', 'Counts'];
  const NOT_FINISHED = 'Not finished';
  const LEFT = ['Left out', 'Left out when each step ended'];
  // The heading of the first section of the fast track ends with the kind words, or is
  // CHANGED_FILES, so a heading that starts with either stands for it.
  const SHORT = [CHECKS, 'Not run'];
  // A fast-track session that escalated adds this section at the end.
  const ESCALATION = 'Escalation';

  // rendered finds each section of the standard track whose raw text differs from the render
  // of the records. The rounds come from open-findings.json of the run's inputs folder, which
  // --inputs names (runInputs of lib/start.cjs): the end hook gives the inputs.json of the
  // harness home, which has no such file beside it. Without --inputs, Summary, Review rounds
  // and Counts are left out, and the check prints that. A run with no store, such as a person's
  // run, has no records of its rounds: they are left out too.
  function rendered(run) {
    const { context } = run;
    if (context.mode !== 'check' || context.offline || !context.workingFolder) return;
    const inputs = context.inputs ? starts.runInputs(
      starts.readStart(context.workingFolder, context.inputs, context.env)) : null;
    const data = gatherReport({ context, cwd: context.workingFolder, env: context.env,
      inputs, kinds: registryOf(context.plugin).finding_kinds, plugin: context.plugin });
    if (!data) {
      run.tell('The tables of the report were not checked: the artifact folder has no ' +
        'build-ledger.json.');
      return;
    }
    if (inputs) {
      run.did('tables from the records');
    } else if (context.inputs) {
      run.tell('Summary, Review rounds and Counts were not checked: a run that a person starts ' +
        'has no records of review rounds.');
    } else {
      run.tell('Summary, Review rounds and Counts were not checked: pass --inputs with the ' +
        'inputs.json of the session.');
    }
    const rounds = ['Summary', 'Review rounds', 'Counts'];
    differs(run, 'report-build', renderReport(data),
      [...FULL.filter((one) => inputs || !rounds.includes(one)), NOT_FINISHED, ...LEFT, UNSEEN]);
  }

  // differs finds each section of titles whose raw text differs from that of want, the text
  // that the records render, with verb, the call of report-build that writes it again. With
  // loose, the empty lines at the end of a section count for nothing: in a report of the fast
  // track that went to a member, ## Escalation follows ## Left out, and want has no such
  // section.
  function differs(run, verb, want, titles, loose = false) {
    const split = (text) => new Map([...splitReport(text)].map(([title, raw]) =>
      [title, loose ? raw.replace(/\n+$/, '\n') : raw]));
    const wanted = split(want);
    const have = split(run.raw.get(FILE));
    for (const title of titles) {
      if (have.get(title) === wanted.get(title)) continue;
      // The heading is cut so that the line has at most 100 characters.
      const line = (name) => `Run ${verb} to write ## ${name} of ${FILE} again.`;
      const again = line(cut(title, 100 - line('').length));
      if (wanted.get(title) === undefined) {
        run.find(`${again}\nThe records give the report no section with that heading.`);
        continue;
      }
      if (have.get(title) === undefined) {
        run.find(`${again}\nThe report has no section with that heading.`);
        continue;
      }
      const a = wanted.get(title).split('\n');
      const b = have.get(title).split('\n');
      let at = 0;
      while (at < a.length && a[at] === b[at]) at += 1;
      run.find(`${again}\nThe section differs from the records at line ${at + 1} of the ` +
        'section.');
    }
  }

  // fastKind returns the kind words of ## Track of the approved proposal in
  // qory.start_artifacts of --inputs, as report-build --fast takes them, or null without
  // --inputs, with an empty qory.start_artifacts, or for a run that is not on the fast track.
  function fastKind(context) {
    if (!context.inputs) return null;
    const { env } = context;
    const start = starts.readStart(context.workingFolder, context.inputs, env);
    if (!start.artifacts) return null;
    const source = new Context(start.artifacts, 'check', env.HOME, start.artifacts);
    source.inputs = context.inputs;
    source.workingFolder = context.workingFolder;
    source.plugin = context.plugin;
    const track = lib.proposalTrack(source, start.track);
    return track && track.fast ? track.kind : null;
  }

  // renderedFast finds each part of a report of the fast track that differs from the render of
  // the records (renderFast): the opening, the text before the first ## heading, and each
  // section. With sent, a report that went to a member, it compares only ## Not run,
  // the parts left out and UNSEEN, as the shortcut at the top lists.
  function renderedFast(run, sent) {
    const { context } = run;
    if (context.mode !== 'check' || context.offline || !context.workingFolder) return;
    const kind = fastKind(context);
    if (!kind) {
      run.tell('Pass --inputs with inputs.json of a fast-track session: the fast-track ' +
        'sections were not checked.');
      return;
    }
    // renderFast reads no round, so the rounds of open-findings.json are not read.
    const data = gatherReport({ context, cwd: context.workingFolder, env: context.env,
      inputs: null, kinds: registryOf(context.plugin).finding_kinds, plugin: context.plugin });
    if (!data) {
      run.tell('The sections of the report were not checked: the artifact folder has no ' +
        'build-ledger.json.');
      return;
    }
    run.did('sections of the fast track from the records');
    const verb = `report-build --fast${sent ? ' --escalate' : ''}`;
    const want = renderFast(data, kind, null, picturedPages(context.root));
    differs(run, verb, want, [...(sent ? [] : [checksTitle(kind)]), 'Not run',
      ...LEFT, UNSEEN], sent);
    const opening = (text) => text.slice(0, text.search(/^## /m));
    if (!sent && opening(run.raw.get(FILE)) !== opening(want)) {
      run.find(`Run ${verb} to write the opening of ${FILE} again.\nThe text before the ` +
        'first ## heading differs from the records.');
    }
  }

  // escalated finds what ## Escalation of md, the text of a report of the fast track, lacks.
  function escalated(run, md) {
    run.did('escalation');
    const all = md.replace(/\r\n?/g, '\n').split('\n');
    const again = `Run report-build --fast --escalate to write ${FILE} again.`;
    if (all[0] !== escalationTitle()) {
      run.find(`${again}\nIts first line is not ${cut(escalationTitle(), 80)}`);
    }
    const body = all.slice(all.indexOf(`## ${ESCALATION}`) + 1);
    const text = body.filter((line) => line.trim());
    if (!text.some((line) => line.startsWith(NOT_SENT))) {
      run.find(`${again}\n## ${ESCALATION} has no line that starts with ${cut(NOT_SENT, 60)}`);
    }
    const why = text.indexOf(whyHeading());
    if (why < 0 || why === text.length - 1) {
      run.find(`${again}\n## ${ESCALATION} has no heading ${cut(whyHeading(), 80)} with a ` +
        'line under it.');
    }
  }

  // needed returns titles without the sections at the end that a report has only with an item:
  // the section optional, the parts left out and UNSEEN, in this order.
  const needed = (titles, optional) => [[UNSEEN], LEFT, [optional]].reduce((end, last) =>
    (last.includes(end.at(-1)) ? end.slice(0, -1) : end), titles);

  function buildReport(run, files) {
    const md = files.get(FILE);
    run.did('sections');
    // The fast track has text before its first ## heading, so only another form gets the
    // finding of sectionTitles for it.
    const found = sections(lines(md), 2).slice(1).map((part) => part.title);
    const stands = found.map((title, at) =>
      (at === 0 && (title.startsWith(CHECKS) || title === CHANGED_FILES) ? CHECKS : title));
    const sent = stands.at(-1) === ESCALATION;
    const fast = same(needed(sent ? stands.slice(0, -1) : stands), SHORT);
    const titles = fast ? found : sectionTitles(run, FILE, md).map((part) => part.title);
    const full = same(needed(titles, NOT_FINISHED), FULL);
    if (!fast && !full) {
      run.find(`Give ${FILE} the sections of the standard track or of the fast track, in order.` +
        `\nIt has ${cut(headings(titles), 120)}.`);
    }
    if (full) rendered(run);
    if (fast) renderedFast(run, sent);
    if (fast && sent) escalated(run, md);
    markdownText(run, FILE, md);
  }

  return {
    type: 'build-report',
    main: FILE,
    words: 'build report',
    reviewer: null,
    check: buildReport,
  };
};
