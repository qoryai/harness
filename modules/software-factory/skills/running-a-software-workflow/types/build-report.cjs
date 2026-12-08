// The check of the type build-report: build-report.md, with the sections of the standard
// track or of the fast track, in order. The fast track has an opening before its first ##
// heading, and the heading of its first section ends with the kind words of the change. In
// a session of a run, with the build ledger of the artifact folder, it renders the sections
// of the standard track again from the records (lib/report-build.cjs) and finds each section
// that differs from the file byte for byte. At push time, outside the session, and in end
// --offline, it checks the order alone.
//
// shortcut: the fast track's sections are checked by their order alone, not by the records,
// and its opening is not compared with anything; the proof of the kind runs in the session as
// checkTrack, and the words of the opening are the writer's. Replace when the session renders
// the fast track again from the records.
//
// A report of the fast track with ## Escalation is that of a session that went to a member.
// The check finds a title, a first line of the section and a ### heading that differ from
// those that process.yaml gives, a section without the line that the run sent no change, and a
// ### heading with no line under it. It does not compare the point or the lines under the heading.
'use strict';

module.exports = (lib) => {
  const {
    NOT_SENT, chooseLine, cut, escalationTitle, gatherReport, headings, lines, markdownText,
    personRun, registryOf, renderReport, same, sectionTitles, sections, splitReport, whyHeading,
  } = lib;

  const FILE = 'build-report.md';
  // The sections of the standard track (FULL), and those of the fast track (SHORT).
  const FULL = ['Summary', 'Steps', 'Review rounds', 'Replies', 'Checks', 'Counts',
    'Not run', 'Left out'];
  // The heading of the first section of the fast track ends with the kind words, so a heading
  // that starts with CHECKS stands for it.
  const CHECKS = 'Checks that the change is ';
  const SHORT = [CHECKS, 'Not run', 'Left out'];
  // A fast-track session that escalated adds this section at the end.
  const ESCALATION = 'Escalation';

  // rendered finds each section of the standard track whose raw text differs from the render
  // of the records. The rounds come from open-findings.json beside --inputs, so without it
  // Summary, Review rounds and Counts are left out, and the check prints that. A run with no
  // store, such as a person's run (personRun), has no records of its rounds: they are left
  // out too.
  function rendered(run) {
    const { context } = run;
    if (context.mode !== 'check' || context.offline || !context.workingFolder) return;
    const person = Boolean(context.inputs) && personRun(context.inputs, context.env,
      context.workingFolder);
    const inputs = person ? null : context.inputs;
    const data = gatherReport({ context, cwd: context.workingFolder, env: context.env,
      inputs, kinds: registryOf(context.plugin).finding_kinds });
    if (!data) {
      run.tell('The tables of the report were not checked: the artifact folder has no ' +
        'build-ledger.json.');
      return;
    }
    if (inputs) {
      run.did('tables from the records');
    } else if (person) {
      run.tell('Summary, Review rounds and Counts were not checked: a run that a person starts ' +
        'has no records of review rounds.');
    } else {
      run.tell('Summary, Review rounds and Counts were not checked: pass --inputs with the ' +
        'inputs.json of the session.');
    }
    const want = splitReport(renderReport(data));
    const have = splitReport(run.raw.get(FILE));
    const rounds = ['Summary', 'Review rounds', 'Counts'];
    for (const title of FULL.filter((one) => inputs || !rounds.includes(one))) {
      if (have.get(title) === want.get(title)) continue;
      const a = want.get(title).split('\n');
      const b = have.get(title).split('\n');
      let at = 0;
      while (at < a.length && a[at] === b[at]) at += 1;
      run.find(`Run report-build to write ## ${title} of ${FILE} again.\nThe section differs ` +
        `from the records at line ${at + 1} of the section.`);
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
    if (text[0] !== chooseLine()) {
      run.find(`${again}\nThe first line of ## ${ESCALATION} does not list what a member ` +
        'can pick, with each other track of process.yaml.');
    }
    if (!text.some((line) => line.startsWith(NOT_SENT))) {
      run.find(`${again}\n## ${ESCALATION} has no line that starts with ${cut(NOT_SENT, 60)}`);
    }
    const why = text.indexOf(whyHeading());
    if (why < 0 || why === text.length - 1) {
      run.find(`${again}\n## ${ESCALATION} has no heading ${cut(whyHeading(), 80)} with a ` +
        'line under it.');
    }
  }

  function buildReport(run, files) {
    const md = files.get(FILE);
    run.did('sections');
    // The fast track has text before its first ## heading, so only another form gets the
    // finding of sectionTitles for it.
    const found = sections(lines(md), 2).slice(1).map((part) => part.title);
    const stands = found.map((title, at) =>
      (at === 0 && title.startsWith(CHECKS) ? CHECKS : title));
    const fast = [SHORT, [...SHORT, ESCALATION]].some((form) => same(stands, form));
    const titles = fast ? found : sectionTitles(run, FILE, md).map((part) => part.title);
    if (!fast && !same(titles, FULL)) {
      run.find(`Give ${FILE} the sections of the standard track or of the fast track, in order.` +
        `\nIt has ${cut(headings(titles), 120)}.`);
    }
    if (same(titles, FULL)) rendered(run);
    if (fast && stands.at(-1) === ESCALATION) escalated(run, md);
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
