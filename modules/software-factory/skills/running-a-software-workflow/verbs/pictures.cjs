// pictures: prints the folder with the current pictures of the changed pages and the name of each
// file, as a reviewer cannot list a folder (currentPages of lib/demo-evidence.cjs). Each picture
// higher than 2,000 px is there in parts, as lib/picture-parts.cjs cuts them, in a folder under
// .notes/ of the artifact folder. With no such picture, it says so. Then a line that starts with
// "Nobody looked at the layout of" names each page of changedPages with no picture, with the
// reason where the report of the developer or the stored build report has one, and each width
// that a page lacks.
'use strict';

const path = require('node:path');

const { takeInputs } = require('../lib/limits.cjs');
const { changedOf, lacking, unseenLine } = require('../lib/page-names.cjs');
const { gathered } = require('../lib/picture-parts.cjs');
const { INPUTS_USAGE } = require('./run.cjs');

function facts(lib) {
  const { Context, Missing, artifactFolder, within } = lib;
  const checks = require('../lib/preflight.cjs')(lib);
  const starts = require('../lib/start.cjs')(lib);
  const { pull } = lib.lockReader;
  const { changedFiles } = require('./screens.cjs').facts(lib);

  // insideApp returns the test of a page that is under address(), the App address, as a page
  // outside it would fail the whole film. With no address, each page passes, and film pages
  // gives the cause. So does the name of a page that a file opens, whose address film pages reads.
  function insideApp(address) {
    let url = null;
    try {
      url = address();
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
    }
    return (page) => url === null || !page.startsWith('/') || within(page, url);
  }

  // changedPages returns the changed pages of the standard track, whose pictures the reviewers of
  // the screens open, for verb: { why } with none, as the change has no screen file or no
  // reviewer reads pictures, else { screens, steps, heads, pages }. screens is the entries of
  // the changed screen files, and pages has { path, name, files } of each page of screenPages,
  // with files the names of its current pictures, and { path, name, why, files } of each page of
  // noPictures.
  function changedPages(io, inputs, verb) {
    const start = starts.readStart(io.cwd, inputs, io.env);
    const surface = lib.readDemoSurface(io.plugin, verb);
    const patterns = surface ? lib.groupMembers(lib.pluginHome(io.plugin), 'reviewers').rows
      .filter((one) => one.patterns && one.from === `provides ${surface.module}`)
      .flatMap((one) => one.patterns) : [];
    if (!patterns.length) return { why: 'no reviewer of the harness reads pictures of pages' };
    const context = new Context(pull(io, 'build-ledger', null, verb), 'check', io.home);
    const steps = lib.stepsOf(context);
    const heads = starts.headsOf(io, verb);
    const screens = changedFiles(io, inputs, steps, start.commits, verb,
      (file) => lib.globs.matchesAny(patterns, file));
    if (!screens.length) return { why: 'no screen file among the changed files' };
    const address = () => (lib.demoAddress(io.plugin, verb).kind === 'none' ? null
      : lib.readPlan(starts.planIo(io, undefined, start)).address);
    const current = new Map(lib.currentPages(context, steps).map((one) => [one.name, one.files]));
    const paths = lib.screenPages(steps, heads, checks.demoScripts(artifactFolder(io), io),
      insideApp(address));
    const pages = changedOf(paths, lib.noPictures(lib.builtRows(steps, heads).reverse(), paths))
      .map((one) => ({ ...one, files: current.get(one.name) || [] }));
    return { why: null, screens, steps, heads, pages };
  }

  // pagesLine returns the line with the folder and the files of the current pictures of the
  // changed pages in the store of context, readable for an agent below the artifact folder root.
  function pagesLine(root, context) {
    const found = gathered(root, lib.currentPages(context, lib.stepsOf(context))
      .map(({ name, version }) => path.join(context.store, 'screenshot', name,
        `v${version.number}`)));
    return found
      ? `Pictures of the changed pages: ${found.folder}, with ${found.names.join(', ')}\n`
      : 'No current pictures of the changed pages.\n';
  }

  return { changedPages, insideApp, pagesLine };
}

module.exports = (lib) => {
  const { changedPages, pagesLine } = facts(lib);
  const options = (what, rest) => takeInputs([what, ...rest].filter((one) => one !== undefined));

  // reasonsOf returns why(words) for the pages with no picture: the reason of the page words in the
  // section UNSEEN of the stored build report, or empty when that report cannot be read or has
  // none.
  function reasonsOf(io) {
    let report = null;
    try {
      report = new lib.Context(lib.lockReader.pull(io, 'build-report', null, 'pictures'), 'check',
        io.home).newest('build-report', lib.BUILD_REPORT_FILE);
    } catch (error) {
      if (!(error instanceof lib.Missing)) throw error;
    }
    const part = report && lib.sections(lib.lines(report.text), 2)
      .find((one) => one.title === lib.UNSEEN);
    return (words) => {
      const line = part ? part.lines.find((one) => one.text.startsWith(`- ${words}: `)) : null;
      return line ? line.text.slice(`- ${words}: `.length).trim() : '';
    };
  }

  function run(io, inputs) {
    const root = lib.artifactFolder(io);
    const context = new lib.Context(root, 'check', io.home);
    io.out.write(pagesLine(root, context));
    const { pages = [] } = changedPages(io, inputs, 'pictures');
    const unseen = pages.map((one) => ({ words: lacking(one, one.files), why: one.why }))
      .filter((one) => one.words);
    if (!unseen.length) return 0;
    const reason = reasonsOf(io);
    // The developer's own reason counts only when the build report could have it: one with a link
    // or a path of the machine is left out.
    const own = (why) => (lib.refused(`- ${why}`, context.machine) ? '' : why);
    io.out.write(`${unseenLine(unseen.map(({ words, why }) => ({ words,
      why: why ? own(why) : reason(words) })))}\n`);
    return 0;
  }

  return {
    pictures: {
      usage: ['pictures --inputs <path>'],
      args: (io, what, rest) => {
        const given = options(what, rest);
        return given.inputs && !given.rest.length ? null : INPUTS_USAGE;
      },
      run: (io, what, rest) => run(io, options(what, rest).inputs),
    },
  };
};
module.exports.facts = facts;
