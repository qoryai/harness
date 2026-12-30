// film: the film of the demo scenarios, from their pushed demo scripts, and the demo evidence of
// each scenario.
//
//   film <scenario> [--inputs <path>] [--artifacts <folder>]
//                         reads the build plan from --inputs or --artifacts, and exits 3 with
//                         neither. It runs the newest demo script of the scenario that counts, in
//                         <folder>/.film/<scenario>/. The runner of preflight starts the app of
//                         the build plan at its App address, in a new window of 1280 x 720 px,
//                         and replays the setup as a sign-in. It then records the page from
//                         the start of step 1 to the last action, with a cursor and a
//                         spreading ring at each click in the colour highlight
//                         of $QORY_HARNESS_HOME/inputs.json, else the harness's, and
//                         ffmpeg makes <scenario>.mp4 and <scenario>.vtt, whose cue of each
//                         step starts at the start of that step. It exits 0, and prints a line
//                         that names the files. A run that fails, in the sign-in or in a step,
//                         stores nothing and exits 1 with the fix first. The film leaves out
//                         the time in which the player only waited for the app, and holds the
//                         result of each step for 3 s (lib/film-cut.cjs). The cap of the bitrate
//                         keeps it within one version of qory.
//   film frames <scenario>
//                         takes two pictures of each step from the frames that film
//                         <scenario> kept in <folder>/.film/<scenario>/, for demo-reviewer:
//                         the page at the start of the step and the page when the step ended,
//                         as frames/step-<N>-start.png and frames/step-<N>-reached.png. The cut
//                         and the longer results of the film do not change them. For each
//                         click, scroll and open after the first action of the step, it also takes
//                         the page just before action <A>, as frames/step-<N>-before-<A>.jpg.
//   film todo             prints the scenarios to film: each of the approved demo scenarios with
//                         a demo script, or none. All are filmed when one has no demo evidence
//                         for the commit of the working folder and the version of its script,
//                         has evidence that it failed, or has evidence of another film than
//                         the others, as the times of the evidence are those of one film. It
//                         also prints the pushed artifacts to withdraw, those of a scenario that
//                         the approved demo scenarios removed.
//   film record <scenario> --review <file> [--media <N>]
//   film record <scenario> --class <class> --cause <text> [--step <N>]
//                         writes <folder>/<scenario>.json, the demo evidence of the scenario
//                         for the commit of the working folder and the newest demo script that
//                         counts. The first form reads the report of demo-reviewer in <file>,
//                         one line "Step <N>: passed" or "Step <N>: failed: <finding>"
//                         for each step, and the line "Class: product",
//                         "Class: script" or "Class: setup" for a failed step. A line "Cause:
//                         <text>" for a failed step becomes the cause of the evidence, which
//                         Build reads; a report without it gives none. A line "Shows <ac-N>:
//                         step <N>" gives a step that shows a criterion of the scenario; with
//                         none, the evidence has the criterion alone. <N> of --media is the
//                         version of the demo-video demo that the session pushed, and the times
//                         are those of demo.json beside that film. A review in which each step
//                         passed needs it; evidence of a failed one has no film.
//                         The second form records a
//                         scenario whose run failed: the steps before step N passed, step N, the
//                         last by default, failed with no finding, and the later steps were not
//                         reached. The text of --cause is the cause of the evidence.
//                         For a failed scenario of the class product or script, it prints the
//                         line "Point: <text>", the text of its point for the verdict, which
//                         demo check matches with the evidence (failedText of
//                         lib/demo-evidence.cjs).
//   film steps [--highlight <colour>]
//                         runs in the step film of the acceptance lock, which qory runs
//                         before the session of record-demos with the app that it started.
//                         It films each demo script of QORY_STEP_INPUTS/demo-script/ as film
//                         <scenario> does, against QORY_APP_ADDRESS, and starts nothing.
//                         The click rings have the colour of --highlight, which lock writes
//                         from the inputs.json of the session; a colour that highlightOf of
//                         lib/browser.cjs refuses, or none, gives the harness's.
//                         A type action of a variable <name> types AGENT_<name>, which qory
//                         gives the step.
//                         It copies the frames of each scenario to
//                         QORY_STEP_OUTPUT/<scenario>/. When each scenario passed, it joins the
//                         films in the order
//                         of the scenarios, with a screen before each, to the one film of the
//                         work item: demo.mp4, demo.vtt and demo.json in QORY_STEP_OUTPUT.
//                         demo.json is { length_ms, scenarios: [{ scenario, start_ms, steps:
//                         [{ start_ms, reached_ms }] }] }, with the times in demo.mp4 of each
//                         screen and of each step. What each call printed and its
//                         status go to STEP_RESULT in the working folder, as scenarios, and
//                         those of the join as demo. failed_scenarios there is the list of
//                         { scenario, title, cause } of each scenario whose script failed in a
//                         step, from which qory returns the work item to Build.
//   film result <scenario>
//                         prints what the step film printed for the scenario, and exits with
//                         its status. It reads first/film/ of qory.step_results in
//                         $QORY_HARNESS_HOME/inputs.json. An app that did not start, or that
//                         ended before the scenario started or had a result, exits 3 with
//                         qory's line and "Kind: setup". For an app that ended, a scenario that
//                         failed also has qory's line, after its cause. With no step film, it
//                         exits 3 with the line of a build plan with no serve command. When
//                         each scenario passed and the join made no film, it exits 3 with the
//                         cause and "Kind: outside", as no change to the work repairs it. For a
//                         scenario that passed, it also prints the lines "What the scenario
//                         shows:", with each criterion and its words.
//   film pages <path>... [--inputs <path> [--folder <name>]] [--artifacts <folder>]
//                         takes pictures of the pages that the paths open, each from its top to
//                         its end, for the two screen reviewers and for the build report of the
//                         fast track: page-<words>-<width>.png in <folder>/.film/pages/, with the
//                         name of the page that namedPages of lib/page-names.cjs gives, at the
//                         widths PAGE_WIDTHS of lib/capture.cjs, beside the pictures of earlier
//                         calls. A page that answers with a status of 400 or more gets no picture
//                         and a line with its path and status. A page that does not open, that
//                         stops answering or that opens another origin gets a line "No picture
//                         of <path>: <why>.", and the call ends there, as the next page needs a
//                         new browser. With no picture of this or an earlier call, and no page
//                         left, the call exits 1.
//                         A path that starts with no / is the name of a page that the file
//                         <folder>/.demo/pages/<name>.json opens (pageActions of
//                         lib/demo-script.cjs), which has its own sign-in. These pages come after
//                         the paths, each in a new page of the browser, and their first picture is
//                         at the width that is next to the one that the actions left. One that
//                         fails gets a line "No picture of <name>: <why>.", the others go on, and
//                         the call exits 0.
//                         A page whose pictures are too large for one version loses its largest,
//                         with a line for each. A line "Push: <arguments of qory>" pushes the
//                         pictures of one page. The pages that the call did not open are on a
//                         last line "Still due: '<path>'...", for another call. With none, a line
//                         "Withdraw: <arguments of qory>" is for each stored artifact that shows
//                         an older change and gets no push. The setup of the first demo script
//                         that counts is the sign-in, if there is one. Each path of the checkout
//                         that the app changed while it ran is put back as it was before the
//                         call, as the commit of the change comes after it: a changed file gets
//                         its content again, and a new file goes (lib/restore.cjs). Only the top
//                         checkout is put back, not a further repository in it. The call prints a
//                         line with those paths, after the fix of a failure, and a line "Could
//                         not restore: <paths>." for those that failed. The artifact folder and
//                         .qory are left as they are. On the fast track, which has no build plan,
//                         the serve row and the line "App address: <url>" come from ## Commands
//                         of the approved proposal. With --folder <name>, on the fast track only,
//                         the app is that of ## Commands in <name>, started in the checkout of
//                         that folder, which is put back.
//   film pages --due --inputs <path> [--report <file>]
//                         takes no picture. Its last line decides: "Pages: '/orders' '/settings'"
//                         lists the pages to film, and "Pages: none: <reason>." says that there
//                         is none. With pictures due, a line "Picture due: " before it has the
//                         cause, and the call empties <folder>/.film/pages/ and writes the pages
//                         to pages.json there, which film pages and report-build --fast read.
//                         On the standard track, the pictures are for the two screen reviewers
//                         (screensDue): due when the whole change has a file in the paths of a
//                         member of the group reviewers that the module of the demo surface
//                         provides. The pages are those of screenPages of lib/demo-evidence.cjs
//                         with no current picture, as currentPages there finds them. A line "No
//                         picture of <files>: <reason>." has the changed files of a change with
//                         no address. A line "No page known for <files>: the report of <step>
//                         has no address." has the screen files of a step whose report has no
//                         address (unpaged).
//                         On the fast track, the pages are those of pagesDue there. A picture
//                         is due for the approved criteria with the check Demo or Person: with
//                         no picture for the commit of HEAD, with a change that no commit has,
//                         or with an open finding that asks for new pictures. With no such
//                         criterion, it is due when the whole change has a screen file
//                         (changeScreens of verbs/screens.cjs). The cause is the criteria or
//                         the count of these files. It reads the open-findings.json beside
//                         --inputs. --report is the report of the developer in the running
//                         step. It pulls the build ledger, and with it index.json.
//   film pages --way start|end --inputs <path>
//                         takes no picture, on the fast track only, and prints the way that the
//                         session of workflow-implement-fast-track takes, as one line (wayOf).
//
// A call takes one scenario, and ends within CALL_MS of lib/budget.cjs, 585 s: the runner ends
// within RUN_BUDGET_MS, 535 s, 15 s more at the latest, and the encode takes ENCODE_MS, 35 s.
// film steps runs in no tool call, so its encodes have more time. The size is that of qory's
// rule for one version: the MP4 and the WebVTT file, each as base64, and an envelope of 16 KiB,
// at most 32 MiB.
// film <scenario> and film pages store nothing in Qory Apiary, write no demo evidence and no
// ledger row: the session pushes the files. Only film record writes demo evidence, to a file.
// In a session with qory.step_results, film record reads demo.json from first/film/output/
// there, and else from .film/.
// Exit 3 means that an input is missing, that ffmpeg or the browser is missing, or that the
// app, the browser or ffmpeg did not run.
// The last line that starts with "Kind: " of a finding sorts its cause for the session: "Kind:
// outside" for one that no change to the repository repairs (no browser, no ffmpeg, a variable
// that the workspace lacks, ffmpeg out of time), and "Kind: setup" for one
// that a change repairs (the app does not start, the sign-in fails). A finding with no such
// line is a failure of the call.
'use strict';

const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { HEIGHT, findBrowser, highlightOf } = require('../lib/browser.cjs');
const git = require('../lib/git.cjs');
const { CALL_MS, RUN_BUDGET_MS, START_MS } = require('../lib/budget.cjs');
const { FRAME_MS, FRAMES_PER_SECOND, PAGE_WIDTHS: WIDTHS, PAGES_FILE, SCREENSHOT_MOST_BYTES,
  pictureTimes, shotsOf, spansOf } = require('../lib/capture.cjs');
const { cut: cutFilm } = require('../lib/film-cut.cjs');
const { screenHtml, screenMs } = require('../lib/film-screens.cjs');
const { takeInputs, takeValue } = require('../lib/limits.cjs');
const { changedOf, lacking: lackingOf, namedPages, pictureFile, plainName, reasonOf } =
  require('../lib/page-names.cjs');
const { variablesOf } = require('../lib/replay.cjs');
const runLists = require('../lib/run-lists.cjs');
const { appEnd, appStart } = require('../lib/runner.cjs');
const startOf = require('../lib/start.cjs');
const { ARTIFACTS_USAGE } = startOf;
const { SCHEMAS } = require('../lib/template.cjs');
const { INPUTS_USAGE } = require('./run.cjs');

const SCREENS = require.resolve('../lib/film-screens.cjs');
const FOLDER = '.film';
// The folder of the pictures of pages in FOLDER.
const PAGES = 'pages';
const ID = /^scenario-[1-9][0-9]?$/;
const FRAME = /^f[0-9]{6}\.jpg$/;
const USAGE = 'Give film a scenario id, or frames, todo, record, steps, result or pages with ' +
  'their arguments.';
// The step film that the acceptance lock writes when Build has demo scenarios and the step
// manifest starts the app. Its command runs this verb from the harness home that qory binds
// for a step with harness, and with variables, qory gives it the run variables that the demo
// scripts list in variables. STEP_RESULT is its result file, in the repository's folder.
const STEP_RESULT = '.qory/film-steps.json';
const FILM_STEP = Object.freeze({ id: 'film',
  command: 'node /opt/qory/harness/modules/core/skills/running-a-workflow/checks.cjs film steps',
  result_file: STEP_RESULT, read_only: Object.freeze([]), harness: true, variables: true });
// The start of the command of a step film with a highlight, which stepCommand writes.
const WITH_HIGHLIGHT = `${FILM_STEP.command} --highlight '`;

// stepCommand returns the command of the step film: with a highlight that highlightOf of
// lib/browser.cjs takes, the command of FILM_STEP with --highlight and the highlight in single
// quotes, which hold it as one word for /bin/sh since it has no quote; else that of FILM_STEP.
function stepCommand(highlight) {
  const colour = highlightOf(highlight, null);
  return colour === null ? FILM_STEP.command : `${WITH_HIGHLIGHT}${colour}'`;
}

// commandHighlight returns the highlight of command, a command that stepCommand wrote, or null
// for a command with none or of another form.
function commandHighlight(command) {
  if (typeof command !== 'string' || !command.startsWith(WITH_HIGHLIGHT) ||
    !command.endsWith('\'') || command.length <= WITH_HIGHLIGHT.length) {
    return null;
  }
  return highlightOf(command.slice(WITH_HIGHLIGHT.length, -1), null);
}
// The path of ffmpeg in the image of qory, which apt installs, and the name for the PATH.
const FFMPEG = ['/usr/bin/ffmpeg', 'ffmpeg'];
// The most time of ffmpeg, and the least: ffmpegLimitMs gives it what is left of CALL_MS.
const FFMPEG_MS = 90000;
const FFMPEG_LEAST_MS = 5000;
// The second encode of the whole film of a work item: its most time, and the preset that keeps
// small text readable at the low rate of a long film. Measured for 10 minutes of a table that
// scrolls half of the time, with ffmpeg 7.1.5 and 2 CPUs in a container: 99 s.
const WHOLE_MS = 600000;
const WHOLE_PRESET = 'medium';
// The most time for the browser to draw the screens.
const SCREENS_MS = 120000;

// The size that qory accepts for one version: the files, each as base64 (ceil(n / 3) * 4
// bytes), plus an envelope of JSON, at most 32 MiB (runapi.MaxBody of qory). The film and its
// captions are the files of the version.
const VERSION_LIMIT = 32 * 1024 * 1024;
const ENVELOPE = 16 * 1024;
// The cap of the bitrate is such that a film takes at most this share of the files that fit one
// version, and is at most MOST_KBIT kbit/s, the rate that a film has when its frames stay still.
const SHARE = 0.8;
const MOST_KBIT = 1500;
// The file with the pictures of the steps for film frames: { step, name, at, file } each, file
// a frame of the capture that film keeps for it.
const SHOTS_FILE = 'shots.json';
const SHOT = /^(start\.png|before-[1-9][0-9]{0,3}\.jpg|reached\.png)$/;
// The most bytes of a frame that can have one colour: with the standard tables of JPEG, one of
// 1280 x 720 px takes 15 KB. Only such a frame is measured.
const PLAIN_BYTES = 16 * 1024;
// The name of the files of the one film of a work item.
const DEMO = 'demo';
const CLASSES = ['product', 'script', 'setup'];
// The line of a report of demo-reviewer with the causes of the failed steps, and the most
// characters of the cause in the evidence, as its schema has it: a longer one is cut.
const CAUSE_LINE = /^(?:\*\*)?Cause:(?:\*\*)?[ \t]+(\S.*)$/;
const MAX_CAUSE = 2000;
// The line of a report of demo-reviewer with a step that shows a criterion.
const SHOWS_LINE = /^Shows (ac-[1-9][0-9]{0,3}): step ([1-9])\b/;
const RECORD_USAGE = 'Give film record a scenario id, then --review, or --class and --cause.\n' +
  'Add --media <N> with --review when each step passed, and --step <N> with --class and ' +
  '--cause to name the failed step.';

// rateCap returns the cap of the bitrate in kbit/s for a film of seconds: the rate at which the
// film takes SHARE of the bytes that fit one version of limit bytes, at most MOST_KBIT.
function rateCap(seconds, limit = VERSION_LIMIT) {
  if (!(seconds > 0)) return MOST_KBIT;
  const files = (limit - ENVELOPE) / 4 * 3;
  return Math.max(Math.min(MOST_KBIT, Math.floor(SHARE * files * 8 / 1000 / seconds)), 1);
}

// The arguments of ffmpeg for the picture and the rate of each film, with the cap kbit.
const encoding = (kbit, preset = 'veryfast') => ['-c:v', 'libx264', '-preset', preset,
  '-crf', '28', '-maxrate', `${kbit}k`, '-bufsize', `${2 * kbit}k`, '-movflags', '+faststart',
  '-an', '-f', 'mp4'];
const QUIET = ['-y', '-hide_banner', '-loglevel', 'error'];
// PAD puts the frame of a narrow window in the middle of 1280 px, with black bars at its sides.
const PAD = `pad=1280:${HEIGHT}:(ow-iw)/2:eval=frame`;

// ffmpegArguments returns the arguments of ffmpeg that make <id>.mp4.tmp from frames.txt, the
// list of frames, with the last frame held for hold seconds. With -reinit_filter 0, ffmpeg
// keeps one filter graph when the size of the frames changes: a new graph starts fps and tpad
// again, which moves the times.
const ffmpegArguments = (id, hold, kbit = MOST_KBIT) => [...QUIET, '-f', 'concat',
  '-reinit_filter', '0', '-i', 'frames.txt', '-vf', `${PAD},fps=${FRAMES_PER_SECOND},` +
  `tpad=stop_mode=clone:stop_duration=${hold},format=yuv420p`, ...encoding(kbit),
  `${id}.mp4.tmp`];

// encodedSize returns the bytes that qory counts for files of the sizes: each file as base64,
// and the envelope.
const encodedSize = (sizes) => ENVELOPE + sizes
  .reduce((sum, size) => sum + Math.ceil(size / 3) * 4, 0);

// mib returns bytes as MiB with one decimal.
const mib = (bytes) => (bytes / 1048576).toFixed(1);

// ffmpegLimitMs returns the time for ffmpeg when the call has run for spent ms: what is left
// of CALL_MS, at most FFMPEG_MS and at least FFMPEG_LEAST_MS.
const ffmpegLimitMs = (spent) => Math.max(Math.min(FFMPEG_MS, CALL_MS - spent), FFMPEG_LEAST_MS);

// stamp returns ms as a WebVTT time, 00:00:03.250.
function stamp(ms) {
  const part = (value, size) => String(Math.floor(value)).padStart(size, '0');
  return `${part(ms / 3600000, 2)}:${part((ms / 60000) % 60, 2)}:${part((ms / 1000) % 60, 2)}.` +
    `${part(ms % 1000, 3)}`;
}

// webvtt returns the WebVTT file of cues, { start, end, title } each, with the times in ms.
// shortcut: a title with & or < reaches the player as written, which may read it as markup.
const webvtt = (cues) => `WEBVTT\n\n${cues.map(({ start, end, title }, at) => `${at + 1}\n` +
  `${stamp(start)} --> ${stamp(Math.max(end, start + 1))}\n${title}`).join('\n\n')}\n`;

// captionOf returns the caption of step at, from 0, of script: its title, and a sentence for each
// stand-in that the scenario first uses there.
const captionOf = (script, at) => (script.stand_ins || [])
  .filter(({ steps }) => Math.min(...steps) === at + 1)
  .reduce((text, { system }) => `${text}${/[.!?]$/.test(text) ? '' : '.'} Stand-in, not the ` +
    `real ${system.replaceAll('-->', '→')}.`, script.steps[at].title);

// captions returns the WebVTT file of script: one cue per step.
const captions = (script, capture) => webvtt(spansOf(capture)
  .map((span, at) => ({ ...span, title: captionOf(script, at) })));

// cuesOf returns { start, end } in ms of each cue of the WebVTT file text that webvtt wrote.
function cuesOf(text) {
  const ms = (clock) => {
    const [h, m, rest] = clock.split(':');
    return ((Number(h) * 60 + Number(m)) * 60 + Number(rest)) * 1000;
  };
  return [...text.matchAll(/^(\d\d:\d\d:\d\d\.\d{3}) --> (\d\d:\d\d:\d\d\.\d{3})$/gm)]
    .map((one) => ({ start: Math.round(ms(one[1])), end: Math.round(ms(one[2])) }));
}

module.exports = (lib) => {
  const { Context, DEMO_FILM, MAX_BYTES, MEDIA, Missing, POINT_TEXT, acceptedScenarios,
    artifactFolder, boundedText, cleanLine, cut, failedText, isObject, liveIn, newestNamed,
    parseJson, plural, readFile, scenarios, schema, short, within, writeJson } = lib;
  const checks = require('../lib/preflight.cjs')(lib);
  const starts = startOf(lib);
  const { pull } = lib.lockReader;
  const { fetcher } = require('../lib/stored-locks.cjs')(lib);
  const cannotBuild = require('../lib/cannot-build.cjs')(lib);
  const { changeScreens, rowEntries } = require('./screens.cjs').facts(lib);
  const { changedPages, insideApp } = require('./pictures.cjs').facts(lib);
  const restorer = require('../lib/restore.cjs')(lib);

  // options returns { inputs, artifacts, folder, highlight, rest } of the arguments, each
  // undefined when it is not given, or { problem }, the line of wrong arguments. --folder needs
  // --inputs. A --highlight with no value has the highlight null.
  function options(args) {
    const { value: highlight, rest: given } = takeValue(args, '--highlight');
    const { inputs, rest: other } = takeInputs(given);
    if (inputs === null) return { problem: INPUTS_USAGE };
    const { value: artifacts, rest: next } = takeValue(other, '--artifacts');
    if (artifacts === null) return { problem: ARTIFACTS_USAGE };
    const { value: folder, rest: left } = takeValue(next, '--folder');
    if (folder === null || (folder !== undefined && !startOf.FOLDER_NAME.test(folder))) {
      return { problem: 'Give --folder once, with the name of a folder of the run.' };
    }
    if (folder !== undefined && inputs === undefined) {
      return { problem: 'Give --folder with --inputs <path>.' };
    }
    return { inputs, artifacts, folder, highlight, rest: left };
  }

  // serveOf returns the serve row of the build plan, which film and film pages read from
  // --inputs or --artifacts only: with neither, the plan would come from the artifact folder of
  // the session, where a member of the run may have written another. In a run, startOnly of
  // lib/start.cjs stops such a call with its line, as every verb that reads the build plan
  // does. verb, film or film pages, stops in a review session and off the base, as
  // checks.serveOf does, with the workflow that runs it on the standard track.
  function serveOf(io, given, verb) {
    if (given.inputs === undefined && given.artifacts === undefined) {
      require('../lib/start.cjs')(lib).startOnly(io, undefined, verb);
      throw new Missing('Give film --inputs or --artifacts, the folder of the pulled build ' +
        'plans.\nWithout either, film would read the build plan from the artifact folder of ' +
        'the session.');
    }
    const fast = fastServe(io, given, verb);
    if (fast === undefined && given.folder !== undefined) {
      throw new Missing(`Give ${verb} --folder only on the fast track.\nOn the standard track ` +
        'the app runs in the working folder.');
    }
    return fast === undefined ? checks.serveOf(io, given, verb, workflowOf(verb)) : fast;
  }

  const workflowOf = (verb) => (verb === 'film pages' ? 'implement-plan' : 'record-demos');

  // fastServe returns { command, url, cwd, fast } of the serve row and the line "App address:"
  // of ## Commands of the approved proposal on the fast track, which has no build plan, or
  // undefined on the standard track. It reads only a pinned folder, as readPlan finds the fast
  // track there, and throws Missing for a proposal with no serve command or no valid address.
  // On a demo surface whose address kind is none, url is null and the proposal has no address.
  // verb stops first in a review session and off the base, as checks.serveStart stops it. On
  // the fast track, film pages runs in the session that builds the change, and its stop in a
  // review session is the one line that this call gives serveStart as fast.
  function fastServe(io, given, verb) {
    const start = checks.serveStart(io, given, verb, workflowOf(verb), verb === 'film pages'
      ? 'Run film pages in the session that builds the change, not in a review session.' : null);
    const pinned = startOf(lib).planIo(io, given.artifacts, start);
    if (!pinned.pinned || pinned.track !== lib.TRACK_LISTS.track) return undefined;
    const proposal = lib.approvedTrack(new Context(artifactFolder(pinned), 'check', io.home),
      pinned.track);
    if (!proposal || !proposal.fast) return undefined;
    // With --folder, the app of that folder of the run: the serve row and the App address of
    // ## Commands in <name>, started in the folder's checkout (namedFolder of lib/start.cjs).
    const place = startOf(lib).namedFolder(io, given.inputs, given.folder, verb);
    const title = lib.commandsTitle(place.name);
    // fit cuts a long first line of a folder's section as folderLines of lib/build.cjs does.
    const fit = (text) => (place.name === '.' ? text : lib.folderLines(text, `## ${title}`));
    const row = lib.oneRow(lib.readPlan(pinned, { folder: place.name }).commands, 'serve');
    if (!row || !row.command) {
      throw new Missing(fit(`Add a serve row with a command to ## ${title} of the proposal, ` +
        'then get it approved.\nThe approved proposal has no serve command, so there is no app ' +
        'to open.'));
    }
    const cwd = git.top(Missing, place.cwd, io.env);
    // On a demo surface whose address kind is none, the replay program starts the app.
    // shortcut: a kind pattern gets the url rule here, as serveOf of lib/preflight.cjs gives it.
    if (lib.demoAddress(io.plugin, verb).kind === 'none') {
      return { command: row.command, url: null, cwd, fast: true };
    }
    const part = lib.sections(lib.lines(proposal.text), 2).find((one) => one.title === title);
    const found = lib.appAddress(part ? part.lines : []);
    if (found.badHost) {
      throw new Missing(fit(`Set the App address host in ## ${title} of the proposal to ` +
        'letters, digits, . and -.\nThe App address of the approved proposal is ' +
        `${short(found.value, 80)}.`));
    }
    if (!found.url) {
      throw new Missing(fit(`Add the line "App address: <url>" to ## ${title} of the proposal, ` +
        'then get it approved.\nThe approved proposal has a serve command, and no http or https ' +
        'address of the app.'));
    }
    return { command: row.command, url: found.url, cwd, fast: true };
  }

  // freshFolder returns the new folder .film/<name> of root. A link in place of .film is
  // refused, and a link in place of the folder is removed: nothing is written outside root.
  function freshFolder(root, name) {
    const base = path.join(root, FOLDER);
    const dir = path.join(base, name);
    try {
      fs.mkdirSync(base, { recursive: true });
      if (!fs.lstatSync(base).isDirectory()) throw new Error('not a folder');
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir);
    } catch {
      throw new Missing(`Make the artifact folder writable, and remove ${FOLDER} if it is a ` +
        `link.\n${path.join(FOLDER, name)} cannot be made.`);
    }
    return dir;
  }

  // caused returns the Missing of a cause that the session sorts by its last line: "Kind:
  // outside" for a cause that no change to the repository repairs, such as a dev container with
  // no browser, and "Kind: setup" for one that a change repairs, such as an app that does not
  // start. A Missing with no Kind line is a failure of the call, for the Failures of the
  // session.
  const caused = (kind, fix, ...details) => new Missing(fix, [...details, `Kind: ${kind}`]);

  // ffmpegMs returns ms, the time for one call of ffmpeg, or io.preflight.ffmpegMs, which only a
  // test sets.
  const ffmpegMs = (io, ms) => (io.preflight || {}).ffmpegMs || ms;

  // cleaned returns work(), and removes dir, the new folder of the call, when work throws.
  function cleaned(dir, work) {
    try {
      return work();
    } catch (error) {
      fs.rmSync(dir, { recursive: true, force: true });
      throw error;
    }
  }

  // lacking returns the Missing of missing, the result of a replay program on a machine that
  // lacks the tool of the demo surface, such as a browser.
  const lacking = (io, missing) => caused('outside', checks.forMember(io,
    `${missing.fix.replace(/\.$/, '')}, then run preflight again.`), missing.why);

  // toolOf throws, before a call makes its folder, the Missing of a machine that lacks the tool
  // that replay, the replay program of the demo surface, needs: the earlier folder stays.
  function toolOf(io, replay) {
    const { missing } = checks.toolCheck(io, replay);
    if (missing) throw lacking(io, missing);
  }

  // ended throws the Missing of a run that has no result, or of a machine that lacks the tool
  // of the demo surface, or returns the result run. again is the command that the fix repeats.
  // With late, a function that returns the Missing of a run whose START_MS ran out before the
  // browser started, that Missing is thrown for it.
  function ended(io, ran, serve, again, late) {
    if (ran.missing) throw lacking(io, ran.missing);
    if (!ran.app.started && !serve.command) {
      throw caused('setup', `Make the app answer at ${short(serve.url, 60)}, then run ${again} ` +
        'again.', `The app did not answer: ${ran.app.why}.`);
    }
    if (!ran.app.started) {
      throw caused('setup', `Make ${short(serve.command, 20)} start the app in the dev ` +
        `container, then run ${again} again.`, `The app did not start: ${ran.app.why}.`);
    }
    if (late && ran.run && ran.run.late) {
      const missing = late();
      missing.more.push('Kind: setup');
      throw missing;
    }
    if (!ran.run) {
      throw new Missing('End the run: the runner returned no result.\nThe script of the film ' +
        'ended with no result.');
    }
    if (ran.run.browser) {
      throw caused('outside', `Fix the browser of the dev container, then run ${again} again.`,
        `The browser did not finish the script: ${ran.run.why}.`);
    }
    return ran.run;
  }

  // failure prints the finding of a run that failed in a step, with the fix first, and returns 1.
  // A line of more, such as the paths that film pages put back, goes into the finding, before
  // its line Kind.
  // A sign-in that failed gets the line "Kind: setup", and a variable with no value in the
  // workspace the line "Kind: outside", for the session to sort. The schema of a demo script
  // allows a variable name of 64 characters; the cut to 31 keeps the first line within 100.
  function failure(io, run, what, again, more = null) {
    const after = more ? `\n${more}` : '';
    const where = run.step === 0 ? 'the sign-in' : `step ${run.step}`;
    const last = `Stored no ${what}: it failed in ${where}.`;
    if (run.variable) {
      io.print([`Add AGENT_${cut(String(run.variable), 31)} in Workspace settings > Secrets ` +
        'and variables > Variables.\n' +
        `Then run ${again} again.\n${run.why}.${after}\nKind: outside`], last);
      return 1;
    }
    io.print([`Check ${where} against the app, then run ${again} again.\n${run.why}.` +
      `${after}${run.step === 0 ? '\nKind: setup' : ''}`], last);
    return 1;
  }

  // quoted returns text as one word of a shell line.
  const quoted = (text) => `'${text.replaceAll('\'', '\'\\\'\'')}'`;

  // shellWords returns paths as words of a shell line, so that a session can type them as they
  // stand: a path can have a & or a ;.
  const shellWords = (paths) => paths.map(quoted).join(' ');

  // place moves file, written in the same folder, to its final name, as writeJson does.
  const place = (temporary, file) => fs.renameSync(temporary, file);

  // regular reports whether file is a regular file, no link.
  function regular(file) {
    try {
      return fs.lstatSync(file).isFile();
    } catch {
      return false;
    }
  }

  // concat returns the frames of capture as the list of the concat demuxer of ffmpeg: each
  // file with the time until the next frame. The last file has the duration 0 and comes twice,
  // since ffmpeg gives the last entry the duration of the one before it, and then it lasts one
  // frame. It throws a Missing for a frame that is no regular file with the name that the
  // runner gives.
  function concat(dir, capture) {
    const lines = [];
    capture.frames.forEach((frame, at) => {
      if (!FRAME.test(frame.file) || !Number.isFinite(frame.at) ||
        !regular(path.join(dir, frame.file))) {
        throw new Missing('End the run: the runner stored a frame that cannot be read.\n' +
          `${short(String(frame.file), 40)} is no regular file.`);
      }
      const next = at + 1 < capture.frames.length ? capture.frames[at + 1].at : frame.at;
      lines.push(`file '${frame.file}'`, `duration ${(Math.max(next - frame.at, 0) / 1000)
        .toFixed(3)}`);
    });
    lines.push(`file '${capture.frames[capture.frames.length - 1].file}'`);
    return `${lines.join('\n')}\n`;
  }

  // runTool runs bin, ffmpeg or a program beside it, with args in dir for limitMs at most, and
  // returns its stdout. A program that fails throws the Missing "End the run: <what>." with the
  // cause, with timedOut set when it ran past limitMs.
  function runTool(io, dir, bin, args, limitMs, what) {
    const done = childProcess.spawnSync(bin, args, { cwd: dir,
      env: { PATH: io.env.PATH || '/usr/bin:/bin' }, encoding: 'utf8', timeout: limitMs,
      killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024 });
    if (done.status === 0) return done.stdout;
    const timedOut = Boolean(done.error && done.error.code === 'ETIMEDOUT');
    const name = path.basename(bin);
    const why = timedOut ? `${name} ran past its limit of ${Math.round(limitMs / 1000)} s`
      : String(done.stderr || '').trim().split('\n')[0] || (done.error
        ? done.error.code || done.error.message : `exit ${done.status}`);
    throw Object.assign(new Missing(`End the run: ${what}.\n${short(why, 160)}`), { timedOut });
  }

  // listFrames writes the list of frames of capture to dir, runs ffmpeg once on it, and places
  // <id>.mp4. A failed ffmpeg throws the Missing of runTool, and leaves no list and no temporary
  // film.
  function listFrames(io, dir, id, capture, ffmpeg, limitMs) {
    const list = path.join(dir, 'frames.txt');
    const film = path.join(dir, `${id}.mp4`);
    try {
      fs.writeFileSync(list, concat(dir, capture), { flag: 'wx' });
      // The last frame lasts one frame by itself, and then stays until the end of the film.
      const hold = Math.max((capture.end - capture.frames[capture.frames.length - 1].at) / 1000 -
        1 / FRAMES_PER_SECOND, 0).toFixed(3);
      runTool(io, dir, ffmpeg, ffmpegArguments(id, hold, rateCap(capture.end / 1000)), limitMs,
        `ffmpeg did not make the film of ${id}`);
      place(`${film}.tmp`, film);
    } catch (error) {
      fs.rmSync(`${film}.tmp`, { force: true });
      throw error;
    } finally {
      fs.rmSync(list, { force: true });
    }
  }

  // limitOf returns the most bytes of one version: VERSION_LIMIT, or io.preflight.filmLimit,
  // which only a test sets.
  const limitOf = (io) => (io.preflight || {}).filmLimit || VERSION_LIMIT;

  // blankFrames returns the set of the files of the frames of capture that show in one of its
  // waits and are blank. A picture is blank when all its pixels have one colour, whatever the
  // colour: a dark page is blank only with nothing on it, and one line of text, a spinner or a
  // grey box is a second colour. The paint events of the browser do not tell this, as they
  // count no box of plain CSS as content. When ffmpeg cannot measure, no picture is blank, so
  // each wait keeps its first second.
  function blankFrames(io, dir, { frames, waits = [] }, ffmpeg, limitMs) {
    const files = frames.filter(({ file, at }, place) => waits.some(({ from, to }) => at < to &&
      (place + 1 === frames.length || frames[place + 1].at > from)) && FRAME.test(file) &&
      regular(path.join(dir, file)) && fs.statSync(path.join(dir, file)).size <= PLAIN_BYTES)
      .map(({ file }) => file);
    if (!files.length) return new Set();
    const list = path.join(dir, 'measured.txt');
    try {
      fs.writeFileSync(list, files.map((file) => `file '${file}'\n`).join(''), { flag: 'wx' });
      const pictures = runTool(io, dir, ffmpeg, [...QUIET, '-f', 'concat', '-i', 'measured.txt',
        '-fps_mode', 'passthrough', '-vf', 'signalstats,metadata=print:file=-', '-f', 'null', '-'],
      limitMs, 'ffmpeg did not measure the frames').split(/^frame:/m).slice(1);
      if (pictures.length !== files.length) return new Set();
      const value = (text, key) => (new RegExp(`signalstats\\.${key}=(\\S+)`).exec(text) || [])[1];
      return new Set(files.filter((_, at) => ['Y', 'U', 'V'].every((plane) => {
        const least = value(pictures[at], `${plane}MIN`);
        return least !== undefined && least === value(pictures[at], `${plane}MAX`);
      })));
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return new Set();
    } finally {
      fs.rmSync(list, { force: true });
    }
  }

  // encode makes SHOTS_FILE, <scenario>.vtt and <scenario>.mp4 in dir from the frames of
  // capture, which has the start of each step. The film is the cut of lib/film-cut.cjs.
  // Then only the frames of SHOTS_FILE stay. limitMs is the time for the measure and the encode
  // together, and an ffmpeg that runs past it is a cause outside the repository.
  function encode(io, dir, script, capture, ffmpeg, limitMs) {
    const id = script.scenario;
    if (!capture || capture.kind !== 'film' || !Array.isArray(capture.frames) ||
      !capture.frames.length || !Array.isArray(capture.starts) ||
      capture.starts.length !== script.steps.length ||
      !Number.isFinite(capture.end)) {
      throw new Missing(`End the run: the runner stored no film of ${id}.\nIts result has no ` +
        'frames or no start of each step.');
    }
    const until = Date.now() + limitMs;
    const film = cutFilm(capture, { blank: blankFrames(io, dir, capture, ffmpeg, limitMs) });
    const text = path.join(dir, `${id}.vtt`);
    fs.writeFileSync(`${text}.tmp`, captions(script, film), { flag: 'wx' });
    place(`${text}.tmp`, text);
    try {
      listFrames(io, dir, id, film, ffmpeg, Math.max(until - Date.now(), 1));
    } catch (error) {
      if (!error.timedOut) throw error;
      throw Object.assign(caused('outside', 'Give the dev container more CPU, then run film ' +
        `${id} again.`, `ffmpeg did not finish the film of ${id} within ` +
        `${Math.round(limitMs / 1000)} s.`), { timedOut: true });
    }
    const shots = shotsOf(capture);
    fs.writeFileSync(path.join(dir, SHOTS_FILE), JSON.stringify(shots));
    const kept = new Set(shots.map(({ file }) => file));
    for (const { file } of capture.frames) {
      if (!kept.has(file)) fs.rmSync(path.join(dir, file), { force: true });
    }
  }

  // filmOf runs the script of scenario `id` and stores its film.
  function filmOf(io, id, given) {
    const root = artifactFolder(io);
    const serve = serveOf(io, given, 'film');
    if (!serve) {
      throw new Missing('Add a serve row with a command to ## Commands of the build plan, then ' +
        'run Plan implementation again.\nThe build plan has no serve command, so ' +
        `${id} has no app to run.`);
    }
    const script = checks.demoScripts(root, io).find((one) => one.scenario === id);
    if (!script) {
      throw new Missing(`Push the demo script of ${id}, then run film ${id} again.\nThe artifact ` +
        `folder has no demo script named ${id} that counts.`);
    }
    return shoot(io, root, { id, serve, script, highlight: sessionHighlight(io) });
  }

  // sessionHighlight returns the member highlight of $QORY_HARNESS_HOME/inputs.json, Qory
  // Apiary's colour of the click rings, or undefined outside a run and for a file that cannot
  // be read, whose fault other checks report: then the film has the colour of the harness.
  function sessionHighlight(io) {
    try {
      return starts.homeHighlight(io, 'film');
    } catch (error) {
      if (error instanceof Missing) return undefined;
      throw error;
    }
  }

  // shoot runs script, the demo script of scenario id, against the app of serve, and stores its
  // film in .film/<id>/ of root. The film draws its click rings in highlight, as highlightOf of
  // lib/browser.cjs takes it. encodeMs is the time for ffmpeg, by default what is left of the
  // tool call.
  function shoot(io, root, { id, serve, script, highlight, encodeMs }) {
    const began = Date.now();
    const keyFix = `Remove the key from the demo scripts, then run film ${id} again.`;
    checks.typedKey(io, script, keyFix);
    const arrow = script.steps.findIndex((one) => one.title.includes('-->'));
    if (arrow >= 0) {
      // The title is the demo scenario's, so the script is at fault, and the session records the
      // step with the class script.
      io.print([`Change the Action of step ${arrow + 1} in the demo scenario so it has no ` +
        `"-->", then film it again.\nA cue of ${id}.vtt cannot hold "-->", which ends the cue ` +
        'in a player.'], `Stored no film: it failed in step ${arrow + 1}.`);
      return 1;
    }
    const ffmpeg = findBrowser(io.env, (io.preflight || {}).ffmpegs || FFMPEG);
    if (!ffmpeg) {
      throw caused('outside', checks.forMember(io, 'Add ffmpeg to the dev container, then run ' +
        'film again.'), `Install ffmpeg: the film of ${id} needs it.`);
    }
    const { replay } = lib.surfaceOf(io.plugin, 'film');
    toolOf(io, replay);
    const dir = freshFolder(root, id);
    return cleaned(dir, () => {
      const capture = { kind: 'film', dir, highlight: highlightOf(highlight) };
      const shorter = { ...io, preflight: { ...io.preflight,
        maxMs: Math.min((io.preflight || {}).maxMs || RUN_BUDGET_MS, RUN_BUDGET_MS) } };
      const ran = checks.runScript(shorter, root, { serve, script, capture, keyFix, replay });
      const run = ended(io, ran, serve,
        `film ${id}`, () => new Missing(`Shorten the sign-in steps of ${id}.json, or make the ` +
          `app start faster, then film it again.\nThe ${START_MS / 1000} s for the app ` +
          'start, the sign-in and the browser ran out before the browser started.'));
      if (!run.ok) {
        fs.rmSync(dir, { recursive: true, force: true });
        return failure(io, run, 'film', `film ${id}`);
      }
      encode(io, dir, script, run.capture, ffmpeg,
        ffmpegMs(io, encodeMs || ffmpegLimitMs(Date.now() - began)));
      io.print([], `Filmed ${id}: ${plural(script.steps.length, 'step')} in ` +
        `${path.join(FOLDER, id, `${id}.mp4`)}, with the captions ${id}.vtt.`);
      return 0;
    });
  }

  // shotsIn returns the list of SHOTS_FILE in dir, the folder of the film of scenario id.
  function shotsIn(dir, id) {
    const file = path.join(dir, SHOTS_FILE);
    if (!regular(file)) {
      throw new Missing(`Run film ${id}, then run film frames ${id} again.\n${path.join(FOLDER,
        id)} has no frames that film kept.`);
    }
    let list = null;
    try {
      list = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      // The check below refuses it.
    }
    if (!Array.isArray(list) || !list.every((one) => isObject(one) && Number.isFinite(one.at) &&
      Number.isSafeInteger(one.step) && one.step > 0 && SHOT.test(one.name) &&
      FRAME.test(one.file) && regular(path.join(dir, one.file)))) {
      throw new Missing('End the run: the film has a list of pictures that cannot be read.\n' +
        `${path.join(FOLDER, id, SHOTS_FILE)} has an entry that is no step, picture, time and ` +
        'frame.');
    }
    return list;
  }

  // framesOf takes the pictures of each step of the film of scenario id in root, those of
  // SHOTS_FILE. One before an action is a JPEG, as a step can have 19 and qory takes at most
  // 64 MiB from the output folder of film steps.
  function framesOf(io, id, root = artifactFolder(io)) {
    const dir = path.join(root, FOLDER, id);
    const shots = shotsIn(dir, id);
    const ffmpeg = findBrowser(io.env, (io.preflight || {}).ffmpegs || FFMPEG);
    if (!ffmpeg) {
      throw caused('outside', checks.forMember(io, 'Add ffmpeg to the dev container, then run ' +
        'film frames again.'), `No ffmpeg exists on this machine, and ${id} has a film.`);
    }
    const folder = path.join(dir, 'frames');
    fs.rmSync(folder, { recursive: true, force: true });
    fs.mkdirSync(folder);
    const lines = [];
    const steps = [...new Set(shots.map(({ step }) => step))];
    for (const step of steps) {
      const names = shots.filter((one) => one.step === step).map(({ name: which, at, file }) => {
        const name = `step-${step}-${which}`;
        runTool(io, dir, ffmpeg, [...QUIET, '-i', file, '-vf', PAD, '-frames:v', '1', '-q:v', '3',
          path.join(folder, name)], FFMPEG_LEAST_MS * 6, `ffmpeg did not take ${name} of ${id}`);
        return `${name} at ${Math.round(at)} ms`;
      });
      lines.push(`Step ${step}: ${names.join(', ')}.`);
    }
    io.print(lines, `Took ${plural(shots.length, 'picture')} of ${id} in ` +
      `${path.join(FOLDER, id, 'frames')}/, two for each step` +
      `${shots.length > steps.length * 2 ? ' and one before each later click, scroll and open'
        : ''}.`);
    return 0;
  }

  // liveScenarios returns the ids of the scenarios that are not removed in the approved demo
  // scenarios, as acceptedScenarios reads them, or null with no approved version.
  function liveScenarios(io) {
    const version = acceptedScenarios(io, 'film');
    return version ? scenarios(version.text).filter((one) => one.id && !one.removed)
      .map((one) => one.id) : null;
  }

  // evidenceOf returns the data of the newest demo evidence of scenario id, or null for none, a
  // withdrawn one and one that is no JSON object.
  function evidenceOf(context, id) {
    const newest = newestNamed(context, 'demo-evidence', id, `${id}.json`);
    if (!newest) return null;
    try {
      const data = parseJson(newest.text, `demo-evidence ${id} version ${newest.number}`);
      return isObject(data) ? data : null;
    } catch {
      return null;
    }
  }

  // todoOf prints the scenarios to film and the artifacts to withdraw.
  function todoOf(io) {
    const root = artifactFolder(io);
    const head = git.head(io.cwd, io.env);
    if (!head) {
      throw new Missing('Run the verb in the checkout of the work.\ngit has no HEAD there.');
    }
    // The scenarios are read first: in a run, their pulls write index.json again.
    const live = liveScenarios(io);
    const context = new Context(root, 'check', io.home);
    // With versions and none accepted, a pull changes nothing.
    if (!live && context.counted('demo-scenarios') !== null) {
      throw new Missing('End the run, and film nothing: no version of the demo scenarios is ' +
        'accepted yet.\nindex.json lists versions of the demo scenarios, and a person accepted ' +
        'none of them.');
    }
    if (!live) {
      throw new Missing('Pull the artifacts again.\nThe artifact folder has no approved demo ' +
        'scenarios.');
    }
    const scripted = live.filter((id) => context.counted('demo-script', id) !== null &&
      !context.withdrawn('demo-script', id));
    const withdraw = ['demo-evidence', 'demo-video', 'screenshot'].flatMap((type) =>
      (context.index ? context.index.artifacts : [])
        .filter((one) => isObject(one) && one.type === type && (ID.test(one.name)
          ? !live.includes(one.name)
          : type === MEDIA.film && one.name === DEMO_FILM && !live.length) &&
          !context.withdrawn(type, one.name) && context.counted(type, one.name) !== null)
        .map((one) => `${type} ${one.name}`));
    // The times of the evidence are those of one film, so all scenarios are filmed or none. The
    // film of a removed scenario is out of date too.
    const films = new Set();
    const due = withdraw.some((one) => one.startsWith('demo-evidence ')) || scripted.some((id) => {
      const evidence = evidenceOf(context, id);
      // A scenario that failed has no film, so it is filmed again, also on the same commit.
      if (!evidence || evidence.commit !== head || !isObject(evidence.script) ||
        evidence.script.version !== context.counted('demo-script', id) ||
        evidence.verdict === 'failed') return true;
      if (!isObject(evidence.media)) return false;
      films.add(evidence.media.version);
      return evidence.media.type !== MEDIA.film || evidence.media.name !== DEMO_FILM ||
        films.size > 1;
    });
    const film = due ? scripted : [];
    io.print([`To film: ${film.length ? film.join(', ') : 'none'}.`],
      `To withdraw: ${withdraw.length ? withdraw.join(', ') : 'none'}.`);
    return 0;
  }

  // recordOptions returns { review, media, klass, cause, step } of the arguments after the
  // scenario of film record, or { problem }. Exactly one form is complete.
  function recordOptions(args) {
    let rest = args;
    const got = {};
    for (const [key, flag] of [['review', '--review'], ['media', '--media'],
      ['klass', '--class'], ['cause', '--cause'], ['step', '--step']]) {
      const taken = takeValue(rest, flag);
      if (taken.value === null) return { problem: RECORD_USAGE };
      got[key] = taken.value;
      rest = taken.rest;
    }
    const whole = (text) => text === undefined || /^[1-9][0-9]{0,5}$/.test(text);
    const reviewed = got.review !== undefined &&
      [got.klass, got.cause, got.step].every((one) => one === undefined);
    const none = got.klass !== undefined && got.cause !== undefined &&
      [got.review, got.media].every((one) => one === undefined);
    if (rest.length || !(reviewed || none) || !whole(got.media) || !whole(got.step) ||
      (got.klass !== undefined && !CLASSES.includes(got.klass))) return { problem: RECORD_USAGE };
    return { ...got, media: got.media && Number(got.media), step: got.step && Number(got.step) };
  }

  // reviewOf returns the verdict of each step and the class from the report of demo-reviewer in
  // file, as { steps: [{ verdict, finding }], klass, cause, shows }, or { problem } with the
  // fix first. cause is the text of its first line "Cause:", or undefined. shows maps each
  // criterion of a line "Shows" to the set of its steps, of the count steps. A step
  // "not-reached" counts too, for a reviewer who stops at the failed step.
  function reviewOf(file, count) {
    const read = boundedText(file);
    if (read.why) {
      return { problem: `Save the report of demo-reviewer in a file of at most ${MAX_BYTES} ` +
        `bytes, then run film record again.\n${short(file, 80)} is no such file.` };
    }
    const steps = [];
    let klass = null;
    let cause;
    const shows = new Map();
    for (const line of read.text.split('\n')) {
      const step = /^Step ([1-9][0-9]?): (passed|failed|not-reached)(?:: (.+))?$/.exec(line);
      if (step && Number(step[1]) === steps.length + 1) {
        steps.push({ verdict: step[2], finding: step[3] });
      }
      const named = /^Class: (product|script|setup)$/.exec(line);
      if (named) klass = named[1];
      const shown = SHOWS_LINE.exec(line.trimEnd());
      if (shown && Number(shown[2]) <= count) {
        shows.set(shown[1], (shows.get(shown[1]) || new Set()).add(Number(shown[2])));
      }
      if (cause === undefined) cause = (CAUSE_LINE.exec(line.trimEnd()) || [])[1];
    }
    const failed = steps.filter((one) => one.verdict === 'failed');
    if (steps.length !== count) {
      return { problem: 'Give the report one line for each step, in order.\nThe forms are ' +
        '"Step <N>: passed" and "Step <N>: failed: <the finding>". ' +
        `The script has ${plural(count, 'step')}, and the report has ` +
        `${plural(steps.length, 'such line')}.` };
    }
    if (failed.some((one) => !one.finding) || (failed.length && !klass)) {
      return { problem: 'Give each failed step a finding and the report a class line.\n' +
        'The forms are "Class: product", "Class: script" and "Class: setup". The report lacks ' +
        'one of them.' };
    }
    return { steps, klass, cause, shows };
  }

  // shownBy returns the ids on the Shows: line of scenario id, in the approved demo scenarios of
  // the artifact folder root, or none.
  function shownBy(io, root, id) {
    const version = lib.approved(new Context(root, 'check', io.home), 'demo-scenarios',
      'demo-scenarios.md', { accepted: true, again: 'run the verb' });
    const found = version && scenarios(version.text).find((one) => one.id === id);
    return found ? found.shows : [];
  }

  // partOf returns the entry { scenario, start_ms, steps } of scenario id in demo.json, which the
  // step film wrote beside the film of all scenarios in dir, or null for a scenario that has no
  // part in it. steps has { start_ms, reached_ms } of each step.
  function partOf(dir, id) {
    const read = boundedText(path.join(dir, `${DEMO_FILM}.json`));
    if (read.why) return null;
    const data = parseJson(read.text, `${DEMO_FILM}.json`, 'scenarios');
    return data.scenarios.find((one) => isObject(one) && one.scenario === id) || null;
  }

  // recordOf writes the demo evidence of scenario id, from the arguments that recordOptions
  // returns in given.
  function recordOf(io, id, given) {
    const root = artifactFolder(io);
    const head = git.head(io.cwd, io.env);
    if (!head) {
      throw new Missing('Run the verb in the checkout of the work.\ngit has no HEAD there.');
    }
    const script = checks.demoScripts(root, io).find((one) => one.scenario === id);
    if (!script) {
      throw new Missing(`Push the demo script of ${id}, then run film record ${id} again.\n` +
        `The artifact folder has no demo script named ${id} that counts.`);
    }
    const context = new Context(root, 'check', io.home);
    const version = context.counted('demo-script', id);
    let steps;
    let part = null;
    let shows = new Map();
    let verdict = 'failed';
    let { klass, cause } = given;
    if (given.review === undefined) {
      const failed = given.step || script.steps.length;
      if (failed > script.steps.length) {
        io.print([`Give --step a step of ${id}.\n${id} has ${plural(script.steps.length, 'step')}.`],
          'Wrote no demo evidence.');
        return 1;
      }
      steps = script.steps.map((_, at) => ({ verdict: at + 1 < failed ? 'passed'
        : at + 1 === failed ? 'failed' : 'not-reached' }));
    } else {
      const reviewed = reviewOf(path.resolve(io.cwd, given.review), script.steps.length);
      if (reviewed.problem) {
        io.print([reviewed.problem], 'Wrote no demo evidence.');
        return 1;
      }
      ({ steps, klass, cause, shows } = reviewed);
      verdict = steps.every((one) => one.verdict === 'passed') ? 'passed' : 'failed';
    }
    if (verdict === 'passed') {
      if (given.media === undefined) {
        io.print(['Give film record --media, the version of the film that you pushed.\nEach step ' +
          `of ${id} passed.`], 'Wrote no demo evidence.');
        return 1;
      }
      const step = stepFilm(io, 'film record');
      part = partOf(step ? path.join(step, 'output') : path.join(root, FOLDER), id);
      if (!part) {
        throw new Missing(`End the run: the film of the work item has no part of ${id}.\nIts ` +
          'review passed each step.');
      }
    }
    const evidence = part ? 'film' : 'none';
    const criteria = shownBy(io, root, id);
    const why = verdict === 'failed' && cause ? cut(cause.trim(), MAX_CAUSE) : '';
    const data = { scenario: id, title: script.title, commit: head, evidence, verdict,
      ...(verdict === 'failed' ? { class: klass } : {}),
      ...(why ? { cause: why } : {}),
      script: { type: 'demo-script', name: id, version },
      ...(part ? { media: { type: MEDIA.film, name: DEMO_FILM, version: given.media },
        start_ms: Math.floor(part.start_ms) } : {}),
      ...(criteria.length ? { shows: criteria.flatMap((criterion) => (shows.has(criterion)
        ? [...shows.get(criterion)].sort((a, b) => a - b).map((step) => ({ criterion, step }))
        : [{ criterion }])) } : {}),
      ...(script.stand_ins ? { stand_ins: script.stand_ins } : {}),
      steps: script.steps.map((step, at) => ({ step: at + 1, title: step.title,
        expected: step.expected, verdict: steps[at].verdict,
        frames: part && part.steps[at]
          ? [{ at: 'start', time_ms: Math.floor(part.steps[at].start_ms) },
            { at: 'reached', time_ms: Math.floor(part.steps[at].reached_ms) }] : [],
        ...(steps[at].finding ? { finding: steps[at].finding } : {}) })) };
    const found = schema.errors(schema.load(SCHEMAS, 'demo-evidence'), data, `${id}.json`);
    if (found.length) {
      io.print([`Fix the input of film record ${id}.\nThe evidence breaks its schema: ` +
        `${short(found[0].split('\n')[0], 120)}`], 'Wrote no demo evidence.');
      return 1;
    }
    writeJson(path.join(root, `${id}.json`), data);
    // The text can have more characters than print shows of a line.
    if (verdict === 'failed' && klass !== 'setup') {
      io.out.write(`Point: ${failedText(context, { data }, POINT_TEXT)}\n`);
    }
    io.print([], `Wrote ${id}.json, the demo evidence of ${id}: ${verdict}, evidence ` +
      `${evidence}.`);
    return 0;
  }

  // inputScripts returns the demo script of each scenario in dir, the folder demo-script of
  // QORY_STEP_INPUTS, in the order of the scenarios: <name>/v<N>/<name>.json, of the newest N.
  // A script that breaks its schema with the actions of the demo surface of the harness of
  // plugin throws Missing.
  function inputScripts(dir, plugin) {
    const number = (name) => Number(name.replace(/^\D+/, ''));
    return fs.readdirSync(dir).filter((one) => ID.test(one))
      .sort((a, b) => number(a) - number(b)).map((name) => {
        const newest = fs.readdirSync(path.join(dir, name)).filter((one) => /^v[1-9][0-9]*$/
          .test(one)).sort((a, b) => number(b) - number(a))[0];
        const words = `demo-script ${name} version ${number(newest)}`;
        const data = parseJson(readFile(path.join(dir, name, newest, `${name}.json`), words),
          words, null);
        const found = lib.scriptErrors(plugin, data, `${name}.json`, 'film steps');
        if (found.length) {
          throw new Missing(`Push a demo script of ${name} that passes its check.`,
            [`${words} breaks its schema: ${found[0].split('\n')[0]}`]);
        }
        return data;
      });
  }

  // printed returns { status, output } of work(), one call of film for a scenario, with what it
  // printed. A Missing that work throws is status 3, printed as checks.cjs prints it.
  function printed(io, work) {
    const out = io.out;
    let output = '';
    io.out = { write: (text) => { output += text; } };
    try {
      const status = work();
      return { status, output };
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      const lines = [error.message, ...(error.more || [])];
      io.print(error.listed ? lines : [lines.join('\n')],
        'Checked nothing: the film could not read its input.');
      return { status: 3, output };
    } finally {
      io.out = out;
    }
  }

  // copyFilm copies the folder frames from from, the folder of a scenario in .film, to to. The
  // film and the frames of the capture stay: qory counts each file of the output folder against
  // its 64 MiB.
  function copyFilm(from, to) {
    const frames = path.join(from, 'frames');
    if (!fs.existsSync(frames)) return;
    fs.mkdirSync(to, { recursive: true });
    fs.cpSync(frames, path.join(to, 'frames'), { recursive: true });
  }

  // joinOf joins the films of scripts in root, in their order, with a screen before each, and
  // writes DEMO.mp4, DEMO.vtt and DEMO.json to output. The parts have the settings of one
  // encoder, so ffmpeg copies them. A film over the limit of one version is encoded once more,
  // at the rate of its length.
  function joinOf(io, root, scripts, output) {
    const parts = scripts.map((script) => ({ script,
      film: path.join(root, FOLDER, script.scenario, script.scenario) }));
    const ffmpeg = findBrowser(io.env, (io.preflight || {}).ffmpegs || FFMPEG);
    const lengthOf = (file) => Math.round(Number(runTool(io, root, path.join(path.dirname(ffmpeg),
      'ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', '-of',
      'default=noprint_wrappers=1:nokey=1', file], FFMPEG_LEAST_MS * 6,
    'ffprobe did not read the length of a film')) * 1000);
    const dir = freshFolder(root, DEMO);
    const screens = parts.map(({ script }, at) => ({
      file: path.join(dir, `f${String(at + 1).padStart(6, '0')}.jpg`),
      html: screenHtml({ place: at + 1, count: parts.length, title: script.title,
        intro: script.intro }) }));
    drawScreens(io, screens);
    const cues = [];
    const list = [];
    const data = { length_ms: 0, scenarios: [] };
    parts.forEach(({ script, film }, at) => {
      const screen = `screen-${at + 1}`;
      listFrames(io, dir, screen, { frames: [{ file: path.basename(screens[at].file), at: 0 }],
        end: screenMs(script.title, script.intro) }, ffmpeg, ffmpegMs(io, FFMPEG_MS));
      const start = data.length_ms;
      const first = start + lengthOf(path.join(dir, `${screen}.mp4`));
      data.length_ms = first + lengthOf(`${film}.mp4`);
      // The film ends on a whole frame, which can be before the end of its last cue.
      const steps = cuesOf(fs.readFileSync(`${film}.vtt`, 'utf8')).map((cue) => (
        { start: first + cue.start, end: Math.min(first + cue.end, data.length_ms) }));
      cues.push({ start, end: first, title: `Scenario ${at + 1} of ${parts.length}: ` +
        script.title.replaceAll('-->', '→') },
      ...steps.map((step, place) => ({ ...step, title: captionOf(script, place) })));
      data.scenarios.push({ scenario: script.scenario, start_ms: start,
        steps: pictureTimes(steps).map((time) => (
          { start_ms: time.start, reached_ms: time.reached })) });
      list.push(`file '${screen}.mp4'`, `file '${path.relative(dir, film)}.mp4'`);
    });
    const [mp4, vtt, json] = ['mp4', 'vtt', 'json'].map((kind) => path.join(dir,
      `${DEMO}.${kind}`));
    fs.writeFileSync(vtt, webvtt(cues));
    fs.writeFileSync(json, `${JSON.stringify(data)}\n`);
    fs.writeFileSync(path.join(dir, 'parts.txt'), `${list.join('\n')}\n`);
    runTool(io, dir, ffmpeg, [...QUIET, '-f', 'concat', '-safe', '0', '-i', 'parts.txt', '-c',
      'copy', '-movflags', '+faststart', mp4], ffmpegMs(io, FFMPEG_MS),
    'ffmpeg did not join the films');
    const size = () => encodedSize([mp4, vtt].map((file) => fs.statSync(file).size));
    if (size() > limitOf(io)) {
      const whole = path.join(dir, 'whole.mp4');
      runTool(io, dir, ffmpeg, [...QUIET, '-i', mp4,
        ...encoding(rateCap(data.length_ms / 1000, limitOf(io)), WHOLE_PRESET), whole],
      ffmpegMs(io, WHOLE_MS), 'ffmpeg did not encode the whole film again');
      place(whole, mp4);
    }
    const length = lengthOf(mp4);
    if (size() > limitOf(io) || Math.abs(length - data.length_ms) > FRAME_MS) {
      throw new Missing('End the run: the film of the work item cannot be stored.\nIt is ' +
        `${mib(size())} MiB encoded, and the limit of one version is ${mib(limitOf(io))} MiB. It ` +
        `is ${length} ms long, and its parts are ${data.length_ms} ms.`);
    }
    for (const file of [mp4, vtt, json]) {
      fs.copyFileSync(file, path.join(output, path.basename(file)));
    }
    io.print([], `Made ${DEMO}.mp4 of ${plural(parts.length, 'demo scenario')}: ` +
      `${Math.round(length / 1000)} s, ${mib(size())} MiB encoded.`);
    return 0;
  }

  // drawScreens writes the picture of each of screens, { file, html }, with the browser of the
  // films.
  function drawScreens(io, screens) {
    const { browsers, browserMs } = io.preflight || {};
    const drawn = childProcess.spawnSync(process.execPath, [SCREENS], { encoding: 'utf8',
      input: JSON.stringify({ browser: findBrowser(io.env, browsers), browserMs, screens }),
      env: { PATH: io.env.PATH || '/usr/bin:/bin', HOME: io.env.HOME || os.tmpdir() },
      timeout: SCREENS_MS, maxBuffer: 1024 * 1024 });
    if (drawn.status !== 0) {
      throw new Missing('End the run: the browser did not draw the screens of the film.\n' +
        short(drawn.stderr.trim().split('\n')[0] || `exit ${drawn.status}`, 160));
    }
  }

  // failedIn returns the entry of failed_scenarios for script, of which film printed output and
  // returned status, or [] when it did not fail in a step. A cause with a Kind line, such as the
  // sign-in or a variable with no value, is not for the return. The second line has the reason.
  function failedIn(script, { status, output }) {
    const step = /: it failed in step (\d+)\.$/.exec(output.trimEnd());
    if (status !== 1 || !step || /^\s*Kind: /m.test(output)) return [];
    return [{ scenario: script.scenario, title: script.title,
      cause: `Step ${step[1]}: ${output.split('\n')[1].trim()}` }];
  }

  // stepsOf is film steps. Each film draws its click rings in highlight, the value of
  // --highlight, as highlightOf of lib/browser.cjs takes it.
  function stepsOf(io, highlight) {
    const { QORY_APP_ADDRESS: address, QORY_STEP_INPUTS: inputs, QORY_STEP_OUTPUT: output } =
      io.env;
    if (!address || !inputs || !output) {
      throw new Missing('Run film steps in the step film of the acceptance lock.\n' +
        'QORY_APP_ADDRESS, QORY_STEP_INPUTS or QORY_STEP_OUTPUT has no value.');
    }
    const scripts = inputScripts(path.join(inputs, 'demo-script'), io.plugin);
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'qory-film-'));
    const serve = { command: null, url: address, cwd: work };
    const results = [];
    const failed = [];
    let demo;
    try {
      for (const script of scripts) {
        const id = script.scenario;
        // A type action types the variable <name>; qory gives the step AGENT_<name>.
        const env = { ...io.env };
        for (const name of variablesOf([...(script.setup || []),
          ...script.steps.flatMap((one) => one.actions)])) {
          if (io.env[`AGENT_${name}`] !== undefined) env[name] = io.env[`AGENT_${name}`];
        }
        runLists.bindHome(env, runLists.boundHome(io.env));
        let got = printed(io, () => shoot({ ...io, env }, work, { id, serve, script, highlight,
          encodeMs: CALL_MS }));
        if (got.status === 0) {
          const frames = printed(io, () => framesOf(io, id, work));
          if (frames.status !== 0) got = frames;
        }
        copyFilm(path.join(work, FOLDER, id), path.join(output, id));
        results.push({ scenario: id, status: got.status, output: got.output });
        failed.push(...failedIn(script, got));
      }
      // The film shows only what works, so one scenario that failed leaves no film.
      if (results.every((one) => one.status === 0)) {
        demo = printed(io, () => joinOf(io, work, scripts, output));
      }
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
    writeJson(path.join(io.cwd, STEP_RESULT), { scenarios: results, failed_scenarios: failed,
      demo }, 'the working folder');
    const count = results.filter((one) => one.status === 0).length;
    io.print([], count ? `Filmed ${plural(count, 'demo scenario')} in ${output}.`
      : 'No demo scenario was filmed.');
    return 0;
  }

  // stepFilm returns first/film of qory.step_results in $QORY_HARNESS_HOME/inputs.json, the
  // results of the step film, or null with no qory.step_results. verb is the verb of the call.
  function stepFilm(io, verb) {
    const session = starts.sessionOf(io, verb);
    return session && session.folder ? path.join(session.folder, 'first', FILM_STEP.id) : null;
  }

  // showsLines returns the lines "What the scenario shows:" for demo-reviewer: each criterion on
  // the Shows: line of scenario id with its words in the approved acceptance criteria.
  function showsLines(io, id) {
    const root = artifactFolder(io);
    const version = lib.approved(new Context(root, 'check', io.home), 'acceptance-criteria',
      'acceptance-criteria.json', { accepted: true, again: 'run the verb' });
    const words = new Map((version ? liveIn(version.text) : []).map((one) => [one.id, one.text]));
    const lines = shownBy(io, root, id).map((one) =>
      `- ${one}${words.has(one) ? `: ${cleanLine(words.get(one))}` : ''}\n`);
    return lines.length ? `What the scenario shows:\n${lines.join('')}` : '';
  }

  // resultOf is film result: it prints what the step film printed for scenario id, with
  // showsLines for a scenario that demo-reviewer judges, and returns its status.
  function resultOf(io, id) {
    const folder = stepFilm(io, 'film result');
    if (!folder) {
      throw new Missing('Run film result in record-demos.\n$QORY_HARNESS_HOME/inputs.json ' +
        'has no qory.step_results.');
    }
    // An app that did not start is a setup fault, as for film <scenario>.
    const steps = path.dirname(path.dirname(folder));
    const ended = appEnd(steps, 'first');
    const app = appStart(steps, 'first');
    if (app) {
      throw caused('setup', app, 'The app did not start, so nothing was filmed.');
    }
    if (!fs.existsSync(path.join(folder, 'result.json'))) {
      throw new Missing('Add a serve row with a command to ## Commands of the build plan, then ' +
        'run Plan implementation again.\nThe build plan has no serve command, so ' +
        `${id} has no app to run.`);
    }
    const read = boundedText(path.join(folder, 'result'));
    let data = null;
    try {
      data = read.why ? null : JSON.parse(read.text);
    } catch {
      data = null;
    }
    const one = isObject(data) && Array.isArray(data.scenarios)
      ? data.scenarios.find((each) => isObject(each) && each.scenario === id) : null;
    const none = !one || !Number.isInteger(one.status) || typeof one.output !== 'string';
    const kind = none ? null : (/^\s*Kind: (\S+)$/m.exec(one.output) || [])[1];
    // Status 3 with "Kind: setup" is a scenario that started after the app ended: no app
    // answered it.
    if (ended && (none || (one.status === 3 && kind === 'setup'))) {
      throw caused('setup', ended, `The app stopped during the checks, so ${id} has no film.`);
    }
    if (none) {
      throw new Missing(`End the run: the step film left no result for ${id}.\nIts log is ` +
        `${path.join(folder, 'log')}.`);
    }
    // Without the film of the work item no scenario that passed can be recorded. That is no
    // fault of the change, so the session ends as for an outside cause. With a scenario that
    // failed, film steps made no film on purpose.
    const joined = isObject(data.demo) ? data.demo : {};
    if (data.scenarios.every((each) => isObject(each) && each.status === 0) &&
      joined.status !== 0) {
      const [first, why = ''] = String(joined.output ||
        'End the run: the step film made no film of the work item.').split('\n');
      throw caused('outside', first, why.trim());
    }
    // The second line of a scenario that failed is its cause for Build. A step can fail only
    // because the app ended, so that line gets the cause of the app too, after its own.
    // qory runs the step before it writes inputs.json, so only this session knows that it runs on
    // the computer of a member.
    const lines = checks.forMember(io, one.output).split('\n');
    if (ended && one.status !== 0 && kind !== 'outside') {
      lines[1] = `${lines[1]} ${ended}`;
    }
    io.out.write(lines.join('\n'));
    if (one.status === 0) io.out.write(showsLines(io, id));
    return one.status;
  }

  // dueArgs returns { report } of the arguments of film pages --due after pages, or null for
  // other arguments.
  function dueArgs(given, args) {
    const { value: report, rest } = takeValue(args, '--report');
    return report !== null && rest.length === 1 && rest[0] === '--due' && given.inputs &&
      given.artifacts === undefined && given.folder === undefined ? { report } : null;
  }

  // wayArgs returns the moment of --way, start or end, of the arguments of film pages after
  // pages, or null for other arguments.
  function wayArgs(given, args) {
    const { value: way, rest } = takeValue(args, '--way');
    return ['start', 'end'].includes(way) && !rest.length && given.inputs &&
      given.artifacts === undefined && given.folder === undefined ? way : null;
  }

  // dueState returns what dueOf and wayOf read: shown, due, paths and without of pagesDue, steps,
  // the rows of the build ledger, heads of headsOf, round of readRound, commit, the head of the
  // working folder, and commits, the start commits. report is the path of --report, or
  // undefined.
  function dueState(io, given, verb, report) {
    const read = starts.readStart(io.cwd, given.inputs, io.env);
    const start = new Context(artifactFolder(starts.planIo(io, undefined, read)), 'check',
      io.home);
    // A work item from before Explore wrote criteria on the fast track has none.
    const launched = start.index && start.index.artifacts.some((one) =>
      one.type === 'acceptance-criteria' && one.approved_version)
      ? lib.launchCriteria(io, verb, 'any') : null;
    const folders = ['.', ...starts.homeFolders(io, verb).map((one) => one.name)];
    const changed = folders.some((name) => {
      const work = git.checkout(Missing, { cwd: starts.homeFolder(io, name, verb).cwd,
        env: io.env });
      return work.changed.some((file) => !work.ignores.has(file));
    });
    const commit = git.head(git.top(Missing, io.cwd, io.env), io.env);
    const round = lib.readRound(path.resolve(io.cwd, given.inputs), io.registry().finding_kinds);
    const context = new Context(pull(io, 'build-ledger', null, verb), 'check', io.home);
    const heads = starts.headsOf(io, verb);
    const pages = lib.pagesDue(context, context, {
      live: launched ? lib.liveIn(launched.text) : [], commit: changed ? null : commit,
      report: report === undefined ? null
        : readFile(path.resolve(io.cwd, report), 'the report of the developer'),
      heads, findings: round ? round.findings : [], run: lib.runId(io, verb),
      inside: insideApp(() => (fastServe(io, given, verb) || { url: null }).url) });
    return { ...pages, steps: lib.stepsOf(context), heads, round, commit,
      commits: read.commits };
  }

  // filmList empties .film/pages/ of the artifact folder and writes pages, { path, name, files,
  // why } of each page that lacks a picture, to PAGES_FILE there. files is the names of the
  // current pictures that the stage has of the page, and why the reason that it has none, when
  // the developer gave one, for the build report.
  const filmList = (io, pages) => writeJson(path.join(freshFolder(artifactFolder(io), PAGES),
    PAGES_FILE), { pages: pages.map(({ path: page, name, files, why }) =>
    ({ path: page, name, files, why })) });

  // unpaged returns the lines "No page known for <files>: the report of <step> has no address."
  // of rows, built rows of the build ledger: one for each row whose report has no page and
  // whose commits changed files of screens, entries of entryOf of verbs/screens.cjs, that no
  // other row with an address changed. It reads no row of a folder with no entry in screens,
  // as the run can lack that folder.
  function unpaged(io, rows, screens, verb) {
    const read = rows.filter((row) => screens.some(({ name }) => name === (row.folder || '.')))
      .map((row) => ({ id: row.id,
        paged: lib.reportPages([row]).length > 0 || lib.noPictures([row], []).length > 0,
        files: new Set(rowEntries(io, row, verb).map(({ shown }) => shown)) }));
    return read.flatMap(({ id, paged, files }) => {
      const left = paged ? [] : screens.filter(({ shown }) => files.has(shown) &&
        !read.some((other) => other.paged && other.files.has(shown)));
      return left.length ? [`No page known for ${names(left)}: the report of ${id} has no ` +
        'address.\n'] : [];
    });
  }

  const names = (entries) => entries.map(({ shown }) => lib.plainText(shown)).join(', ');

  // screensDue is film pages --due on the standard track.
  function screensDue(io, given) {
    const verb = 'film pages';
    const none = (why) => {
      io.print([], `Pages: none: ${why}.`);
      return 0;
    };
    const { why, screens, steps, heads, pages } = changedPages(io, given.inputs, verb);
    if (why) return none(why);
    // A page that lacks a picture at some widths only is not due: it was too large before too.
    filmList(io, pages.filter((one) => lackingOf(one, one.files)));
    const shown = pages.filter((one) => one.why === undefined);
    const due = shown.filter((one) => !one.files.length);
    if (shown.length && !due.length) return none('the stage has the pictures of the change');
    io.out.write(`Picture due: ${plural(screens.length, 'changed screen file')}.\n`);
    if (!due.length) {
      io.out.write(`No picture of ${names(screens)}: no report and no demo script has the ` +
        'address of a page.\n');
      return none('no page has an address');
    }
    io.out.write(unpaged(io, lib.builtRows(steps, heads), screens, verb).join(''));
    // io.print cuts a long line, so a line that the session runs or reads whole is written here.
    io.out.write(`Pages: ${shellWords(due.map((one) => one.path))}\n`);
    return 0;
  }

  // dueOf is film pages --due.
  function dueOf(io, given, { report }) {
    const verb = 'film pages';
    if (starts.runTrack(io, verb) !== lib.TRACK_LISTS.track) return screensDue(io, given);
    const { shown, due, paths, without, steps, commits } = dueState(io, given, verb, report);
    const ids = (list) => list.map((one) => one.id).join(', ');
    let cause = ids(due);
    let why = null;
    if (!shown.length) {
      const change = changeScreens(io, given.inputs, steps, commits, verb);
      cause = plural(change.screens.length, 'changed screen file');
      if (change.why) why = `no criterion needs a picture, and ${change.why}`;
    } else if (!due.length) {
      why = `the change has the pictures of ${ids(shown)}`;
    }
    if (!why && paths.length + without.length) filmList(io, changedOf(paths, without));
    if (!why && !paths.length) why = 'no criterion and no report has the address of a page';
    if (!why) io.out.write(`Picture due: ${cause}.\n`);
    io.out.write(`Pages: ${why ? `none: ${why}.` : shellWords(paths)}\n`);
    return 0;
  }

  // wayOf is film pages --way: it prints the way that the session takes, from the records that
  // the session would else weigh. At the start, with no step begun:
  // - "Way: build" when the change is not built, that is, no done row small-change stands in the
  //   build ledger, or when a point of feedback or a finding is left to build, but no point that
  //   cannot be built (lib/cannot-build.cjs). With a finding on a criterion whose picture is due,
  //   it is also the way when the newest done step of the commit is of an earlier run and pushed
  //   no picture: the address of the page may be wrong, and only a developer corrects it;
  // - "Way: pictures" when only the picture of a criterion is due, and a page has its address. A
  //   finding on such a criterion is no more to build, nor is one of a reviewer of the report,
  //   report-<role>, beside it;
  // - "Way: report" when nothing is due.
  // At the end, after the steps, "Way: pictures" when a picture is due and each step replayed,
  // so that this session filmed nothing; else "Way: submission".
  function wayOf(io, given, moment) {
    const verb = 'film pages';
    if (starts.runTrack(io, verb) !== lib.TRACK_LISTS.track) {
      throw new Missing('Give film pages --way only on the fast track.\nThe standard track has ' +
        'one way.');
    }
    const { due, paths, steps, heads, round, commit } = dueState(io, given, verb);
    const run = lib.runId(io, verb);
    const pictures = due.length > 0 && paths.length > 0;
    const tell = (way) => {
      io.print([], `Way: ${way}`);
      return 0;
    };
    if (moment === 'end') {
      const session = Number(io.env.QORY_SESSION || 1);
      const ran = steps.some((one) => one.run === run && one.session === session &&
        one.workflow === 'implement-fast-track' && one.state === 'done');
      return tell(pictures && !ran ? 'pictures' : 'submission');
    }
    const context = new Context(artifactFolder(io), 'check', io.home);
    context.spawn = io.spawn || null;
    context.fetch = fetcher(io, verb);
    const built = lib.builtRows(steps, heads).some((one) => one.id === 'small-change');
    const parts = cannotBuild.left(io, steps).map(({ row }) => row.id);
    if (!built || lib.openFixes(context, lib.storedFeedback(context), heads, true)
      .some((point) => !parts.includes(`fix:${point.id}`))) {
      return tell('build');
    }
    const findings = round ? [...round.findings, ...round.accepted] : [];
    if (!findings.length) return tell(pictures ? 'pictures' : 'report');
    const onDue = (one) => one.source.kind === 'criterion' &&
      due.some(({ id }) => id === one.source.name);
    const last = steps.findLast((one) => one.workflow === 'implement-fast-track' &&
      one.state === 'done');
    const missed = last && last.run !== run && last.commit === commit &&
      !lib.pushedPages(last).length;
    return tell(pictures && !missed && findings.some(onDue) && findings.every((one) => onDue(one) ||
      one.from.startsWith('report-')) ? 'pictures' : 'build');
  }

  // fileOf returns { name, actions } of the page called name that a file opens, or { name, why }
  // when no run can open it: pageActions found why, or an action types a key of the run.
  function fileOf(io, root, name, url) {
    const got = lib.pageActions(root, name, io.plugin, url);
    if (got.why) return { name, why: got.why };
    try {
      checks.typedKey(io, { setup: got.actions }, `Remove the key from ${name}.`);
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      return { name, why: error.more[0].replace(/\.$/, '') };
    }
    return { name, actions: got.actions };
  }

  // firstAt returns WIDTHS with the one next to the width that actions left first, then the
  // others by their distance to it: a part of a page can be open at that width only.
  function firstAt(actions) {
    const { width = WIDTHS.at(-1) } = actions.findLast((one) => one.do === 'resize') || {};
    return [...WIDTHS].sort((a, b) => Math.abs(a - width) - Math.abs(b - width));
  }

  // pagesOf takes the pictures of the pages of all: the paths, then the names of the pages that a
  // file opens.
  function pagesOf(io, all, given) {
    const root = artifactFolder(io);
    const isName = (one) => plainName(one) === one;
    const paths = all.filter((one) => !isName(one));
    const serve = serveOf(io, given, 'film pages');
    if (!serve) {
      throw new Missing('Add a serve row with a command to ## Commands of the build plan, then ' +
        'run Plan implementation again.\nThe build plan has no serve command, so there is no ' +
        'app to open.');
    }
    // With no address, on a demo surface whose address kind is none, a page is any path.
    const outside = paths.find((one) => !one.startsWith('/') ||
      (serve.url !== null && !within(one, serve.url)));
    if (outside) {
      io.print([`Open only pages ${serve.url === null ? '' : `under ${cut(serve.url, 60)}, `}` +
        `as paths that start with /.\n${short(outside, 80)} is no such page.`],
      'Took no pictures of pages.');
      return 1;
    }
    const opened = all.filter(isName).map((name) => fileOf(io, root, name, serve.url));
    const files = opened.filter((one) => !one.why);
    const wrong = opened.filter((one) => one.why);
    const missed = wrong.map(({ name, why }) => `No picture of ${name}: ${why}.`);
    // A file that opens no page fails as its first action would.
    const reasons = new Map(wrong.map(({ name }) => [name, reasonOf({ action: 'open' })]));
    if (!paths.length && !files.length) {
      explained(root, reasons);
      io.out.write(`${[...missed, ...withdrawals(io, root, serve.fast)].join('\n')}\n`);
      return 0;
    }
    const first = checks.demoScripts(root, io)[0];
    const script = { scenario: 'pages', setup: first ? first.setup : [], steps: paths.map(
      (url) => ({ actions: [{ do: 'open', url }] })) };
    const keyFix = 'Remove the key from the demo scripts, then run film pages again.';
    checks.typedKey(io, script, keyFix);
    const { replay } = lib.surfaceOf(io.plugin, 'film pages');
    toolOf(io, replay);
    const dir = freshFolder(root, 'new-pages');
    // The commit of the change comes after the pictures, so what the app writes in the checkout
    // is put back; the line of those paths follows the other lines.
    const top = serve.cwd;
    const before = restorer.changes(io.env, top, root, true);
    let restored = null;
    // told puts the line of restored into the finding of a thrown Missing, before its line Kind.
    const told = (error) => {
      if (!restored || !(error instanceof Missing) || error.listed) return error;
      const all = [error.message, ...(error.more || [])].join('\n').split('\n');
      all.splice(/^Kind: /.test(all.at(-1)) ? all.length - 1 : all.length, 0, restored);
      error.message = all[0];
      error.more = all.slice(1);
      return error;
    };
    return cleaned(dir, () => {
      const capture = { kind: 'pages', dir, widths: WIDTHS };
      const runs = files.map(({ name, actions }, at) => ({ name, actions,
        dir: path.join(dir, `${at + 1}`), widths: firstAt(actions) }));
      for (const one of runs) fs.mkdirSync(one.dir);
      let ran;
      try {
        ran = checks.runScript(io, root, { serve, script, capture, keyFix, replay,
          files: runs });
      } catch (error) {
        restored = restorer.putBack(io.env, top, root, before);
        throw told(error);
      }
      restored = restorer.putBack(io.env, top, root, before);
      let run;
      try {
        run = ended(io, ran, serve, 'film pages');
      } catch (error) {
        throw told(error);
      }
      if (!run.ok) {
        fs.rmSync(dir, { recursive: true, force: true });
        // The sign-in comes before each page of the call, so it is a step on the way to all.
        if (run.step === 0) {
          explained(root, new Map(all.map((page) => [page, reasonOf({ action: 'open' })])));
        }
        return failure(io, run, 'pictures of pages', 'film pages', restored);
      }
      // A page that answers with an error, or that does not open, is no proof: it has no
      // picture and one line.
      const { refused = [], reached = paths.length } = paths.length ? run.capture : {};
      const fix = (one) => `Check ${short(paths[one.step - 1], 50)} against the app: ` +
        `${one.why || `it answered ${one.status}`}.`;
      const taken = paths.slice(0, reached)
        .filter((one, at) => !refused.some(({ step }) => step === at + 1))
        .map((page, at) => ({ page, dir, number: at + 1 }));
      const left = paths.slice(reached);
      for (const one of refused) reasons.set(paths[one.step - 1], reasonOf(one));
      // Each file has a run of its own. One that the browser did not finish is still due, as the
      // failure may be of the page before it.
      runs.forEach(({ name, dir: folder }, at) => {
        const { capture: got } = ran.runs[at + (paths.length ? 1 : 0)];
        const { refused: [bad] = [], reached: begun = 1 } = got || { reached: 0 };
        if (bad) {
          missed.push(`No picture of ${name}: ${bad.why || `it answered ${bad.status}`}.`);
          reasons.set(name, reasonOf(bad));
        } else if (begun) taken.push({ page: name, dir: folder, number: 1 });
        else left.push(name);
      });
      explained(root, reasons);
      if (!taken.length && !left.length && !missed.length && !pictured(root).length) {
        fs.rmSync(dir, { recursive: true, force: true });
        const errors = refused.map(fix);
        if (restored) errors.push(`${errors.pop()}\n${restored}`);
        io.print(errors, 'Took no pictures of pages.');
        return 1;
      }
      const lines = [...refused.map((one) => (one.why
        ? `No picture of ${paths[one.step - 1]}: ${one.why}.` : fix(one))),
        ...missed, ...(restored ? [restored] : []),
        ...(taken.length ? [`Took ${plural(WIDTHS.length * taken.length, 'picture')} of ` +
          `${plural(taken.length, 'page')} in ${path.join(FOLDER, PAGES)}/ at ` +
          `${WIDTHS.join(', ')} px.`] : []),
        ...kept(root, dir, taken), ...(left.length ? [`Still due: ${shellWords(left)}`]
          : withdrawals(io, root, serve.fast))];
      io.out.write(`${lines.join('\n')}\n`);
      return 0;
    });
  }

  // listOf returns the pages of PAGES_FILE in folder, or none for a list that cannot be read.
  function listOf(folder) {
    try {
      return JSON.parse(fs.readFileSync(path.join(folder, PAGES_FILE), 'utf8')).pages;
    } catch {
      return [];
    }
  }

  // explained writes why each page of reasons, a map from a page to words for a person, has no
  // picture to PAGES_FILE in .film/pages/ of root, for the pages that are there.
  function explained(root, reasons) {
    const folder = path.join(root, FOLDER, PAGES);
    const pages = listOf(folder);
    if (!pages.some((one) => reasons.has(one.path))) return;
    writeJson(path.join(folder, PAGES_FILE), { pages: pages.map((one) =>
      (reasons.has(one.path) ? { ...one, why: reasons.get(one.path) } : one)) });
  }

  // pictured returns the pages of PAGES_FILE in .film/pages/ of root that have a picture there.
  function pictured(root) {
    const folder = path.join(root, FOLDER, PAGES);
    return listOf(folder).filter(({ name }) =>
      WIDTHS.some((width) => regular(path.join(folder, pictureFile(name, width)))));
  }

  // kept moves the pictures pages-<number>-<width>.png of dir of each { page, dir, number } of
  // taken to .film/pages/ of root under the name of the page, adds a page that the list there
  // lacks to it, and removes dir. It returns the lines of film pages for them: "No picture of" for
  // the largest ones of a page that one version has no room for, which it removes, and "Push:".
  function kept(root, dir, taken) {
    const folder = path.join(root, FOLDER, PAGES);
    const old = listOf(folder);
    if (!old.length) freshFolder(root, PAGES);
    const pages = [...old, ...namedPages([...old.map((one) => one.path),
      ...taken.map((one) => one.page)])
      .filter((one) => !old.some(({ path: page }) => page === one.path))];
    writeJson(path.join(folder, PAGES_FILE), { pages });
    const lines = taken.flatMap(({ page, dir: from, number }) => {
      const { name } = pages.find((one) => one.path === page);
      const shots = WIDTHS.map((width) => {
        const file = path.join(folder, pictureFile(name, width));
        place(path.join(from, `pages-${number}-${width}.png`), file);
        return { width, file, bytes: fs.statSync(file).size };
      });
      const fits = [...shots].sort((a, b) => a.bytes - b.bytes);
      const large = [];
      while (fits.reduce((sum, one) => sum + one.bytes, 0) > SCREENSHOT_MOST_BYTES) {
        large.push(fits.pop());
      }
      for (const { file } of large) fs.rmSync(file);
      const push = shots.filter((one) => fits.includes(one)).map((one) => quoted(one.file));
      return [...large.map(({ width }) => `No picture of ${page} at ${width} px: it is too large ` +
        'to store.'), ...(push.length ? [`Push: artifact push screenshot --name ${name} --note ` +
        `${quoted(page)} ${push.join(' ')}`] : [])];
    });
    fs.rmSync(dir, { recursive: true, force: true });
    return lines;
  }

  // withdrawals returns the line "Withdraw:" of each stored artifact with pictures of pages that
  // neither shows the change as it is nor gets a push of the pictures in .film/pages/ of root. On
  // the fast track, where the change is not committed yet, each stored picture is an older one.
  function withdrawals(io, root, fast) {
    const context = new Context(root, 'check', io.home);
    const current = fast ? [] : lib.currentPages(context, lib.stepsOf(context));
    const pushed = pictured(root);
    return lib.storedPages(context).filter(({ name }) =>
      ![...current, ...pushed].some((one) => one.name === name))
      .map(({ name }) => `Withdraw: artifact push screenshot --name ${name} --withdraw`);
  }

  return {
    film: {
      usage: ['film <scenario> [--inputs <path>] [--artifacts <folder>]',
        'film frames <scenario>', 'film todo',
        'film record <scenario> --review <file> --media <N>',
        'film record <scenario> --class <class> --cause <text> [--step <N>]',
        'film steps [--highlight <colour>]', 'film result <scenario>',
        'film pages <path>... [--inputs <path> [--folder <name>]] [--artifacts <folder>]',
        'film pages --due --inputs <path> [--report <file>]',
        'film pages --way start|end --inputs <path>'],
      args: (io, what, rest) => {
        const given = options([what, ...rest].filter((one) => one !== undefined));
        if (given.problem) return given.problem;
        const [first, ...paths] = given.rest;
        if (given.highlight !== undefined && first !== 'steps') return USAGE;
        if (first === 'pages' && paths.includes('--due')) {
          return dueArgs(given, paths) ? null
            : 'Give film pages --due only --inputs and --report, each once, with a path.';
        }
        if (first === 'pages' && paths.includes('--way')) {
          return wayArgs(given, paths) ? null
            : 'Give film pages --way start or --way end, with --inputs <path> only.';
        }
        if (first === 'pages' ? paths.length > 0 : given.rest.length === 1 && ID.test(first)) {
          return null;
        }
        if (['frames', 'result'].includes(first) && paths.length === 1 &&
          ID.test(paths[0])) {
          return null;
        }
        if (['todo', 'steps'].includes(first) && !paths.length) return null;
        if (first === 'record' && ID.test(paths[0] || '')) {
          return recordOptions(paths.slice(1)).problem || null;
        }
        return USAGE;
      },
      run: (io, what, rest) => {
        const given = options([what, ...rest].filter((one) => one !== undefined));
        const [first, ...paths] = given.rest;
        if (first === 'frames') return framesOf(io, paths[0]);
        if (first === 'todo') return todoOf(io);
        if (first === 'steps') return stepsOf(io, given.highlight);
        if (first === 'result') return resultOf(io, paths[0]);
        if (first === 'record') {
          return recordOf(io, paths[0], recordOptions(paths.slice(1)));
        }
        if (first === 'pages' && paths.includes('--due')) {
          return dueOf(io, given, dueArgs(given, paths));
        }
        if (first === 'pages' && paths.includes('--way')) {
          return wayOf(io, given, wayArgs(given, paths));
        }
        return first === 'pages' ? pagesOf(io, paths, given) : filmOf(io, first, given);
      },
    },
  };
};
module.exports.FFMPEG_MS = FFMPEG_MS;
module.exports.FILM_STEP = FILM_STEP;
module.exports.commandHighlight = commandHighlight;
module.exports.stepCommand = stepCommand;
module.exports.ffmpegLimitMs = ffmpegLimitMs;
module.exports.FRAMES_PER_SECOND = FRAMES_PER_SECOND;
module.exports.ffmpegArguments = ffmpegArguments;
module.exports.captions = captions;
module.exports.rateCap = rateCap;
module.exports.shotsOf = shotsOf;
module.exports.cuesOf = cuesOf;
module.exports.pictureTimes = pictureTimes;
module.exports.webvtt = webvtt;
module.exports.encodedSize = encodedSize;
module.exports.stamp = stamp;
