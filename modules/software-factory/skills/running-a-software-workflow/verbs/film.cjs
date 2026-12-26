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
//                         that names the files. A run that fails in the sign-in, or in a step
//                         before anything was recorded, stores nothing and exits 1 with the
//                         fix first. A run that fails in step N after the film began keeps the
//                         film of the steps up to N (no size limit applies), writes failed.json
//                         with the step, and exits 5 with the line "Start demo-reviewer on step
//                         N of <scenario>, then record it.". The first encode (pass
//                         1) caps the bitrate so that the film fits one version of qory. When
//                         the film is still over the limit, the call keeps .film/<scenario>/
//                         with the frames and exits 4 with the line "Run film recode
//                         <scenario>.".
//   film recode <scenario>
//                         encodes the kept frames again (pass 2), at 960 x 540 px, with a
//                         lower quality and half the cap, within what is left of CALL_MS. A
//                         film that fits replaces the first one and the frames go. A film that
//                         is still over the limit exits 1 with the fix first, and removes
//                         .film/<scenario>/. A pass 2 that ffmpeg does not finish in time
//                         exits 3 and keeps the frames.
//   film frames <scenario>
//                         takes two pictures of each step from <scenario>.mp4 of
//                         <folder>/.film/<scenario>/, for demo-reviewer: the page at the start
//                         of the step and the page when the step ended, as
//                         frames/step-<N>-start.png and frames/step-<N>-reached.png. For each
//                         click, scroll and open after the first action of the step, it also takes
//                         the page just before action <A>, as frames/step-<N>-before-<A>.jpg.
//   film todo             prints the scenarios to film: each of the approved demo scenarios with
//                         a demo script, or none. All are filmed when one has no demo evidence
//                         for the commit of the working folder and the version of its script,
//                         has evidence of the class setup, or has evidence of another film than
//                         the others, as the times of the evidence are those of one film. It
//                         also prints the pushed artifacts to withdraw, those of a scenario that
//                         the approved demo scenarios removed.
//   film record <scenario> --review <file> --media <N>
//   film record <scenario> --class <class> --cause <text> [--step <N>]
//                         writes <folder>/<scenario>.json, the demo evidence of the scenario
//                         for the commit of the working folder and the newest demo script that
//                         counts. The first form reads the report of demo-reviewer in <file>,
//                         one line "Step <N>: passed", "Step <N>: failed: <finding>" or "Step
//                         <N>: not-reached" for each step, and the line "Class: product",
//                         "Class: script" or "Class: setup" for a failed step. A line "Cause:
//                         <text>" for a failed step becomes the cause of the evidence, which
//                         Build reads; a report without it gives none. A line "Shows <ac-N>:
//                         step <N>" gives the step that shows a criterion of the scenario; with
//                         none, the evidence has the criterion alone. <N> of --media is the
//                         version of the demo-video demo that the session pushed, and the times
//                         are those of demo.json beside that film. After a run that failed in a
//                         step, the report fails that step and does not reach the later ones.
//                         The second form records a
//                         scenario with no film: the steps before step N passed, step N, the
//                         last by default, failed with no finding, and the later steps were not
//                         reached. The text of --cause is the cause of the evidence.
//   film steps [--highlight <colour>]
//                         runs in the step film of the acceptance lock, which qory runs
//                         before the session of record-demos with the app that it started.
//                         It films each demo script of QORY_STEP_INPUTS/demo-script/ as film
//                         <scenario> --film does, against QORY_APP_ADDRESS, and starts
//                         nothing; a script with the evidence pictures gets its pictures too.
//                         The click rings have the colour of --highlight, which lock writes
//                         from the inputs.json of the session; a colour that highlightOf of
//                         lib/browser.cjs refuses, or none, gives the harness's.
//                         A type action of a variable <name> types AGENT_<name>, which qory
//                         gives the step.
//                         A film over the limit gets film recode, then film frames. It copies
//                         the film, its captions, the pictures, the frames and failed.json of
//                         each scenario to QORY_STEP_OUTPUT/<scenario>/, and writes what each
//                         call printed and its status to STEP_RESULT in the working folder.
//   film result <scenario>
//                         prints what the step film printed for the scenario, and exits with
//                         its status. It reads first/film/ of qory.step_results in
//                         $QORY_HARNESS_HOME/inputs.json. An app that did not start exits 3
//                         with qory's line and "Kind: setup". With no step film, it exits 3
//                         with the line of a build plan with no serve command. For a scenario
//                         that demo-reviewer judges, exit 0 or 5, it also prints the lines
//                         "What the scenario shows:", with each criterion and its words.
//   film pages <path>... [--inputs <path> [--folder <name>]] [--artifacts <folder>]
//                         takes pictures of the pages that the paths open, each from its top
//                         to its end, for the two screen reviewers and for the build report of
//                         the fast track: pages-<N>-<width>.png in <folder>/.film/pages/ for
//                         the Nth path, at the widths PAGE_WIDTHS of lib/capture.cjs. A page
//                         that answers with a status of 400 or more gets no picture and a line
//                         with its path and status, and the others are numbered without it;
//                         with no other, the call exits 1. The setup of the first
//                         demo script that counts is the sign-in, if there is one. On the fast
//                         track, which has no build plan, the serve row and the line "App
//                         address: <url>" come from ## Commands of the approved proposal, and
//                         the call also writes pages.json, the list { paths } that
//                         report-build --fast reads. There, each path of the checkout that
//                         the app changed while it ran is put back as it was before the call,
//                         as the commit of the change comes after it: a changed file gets its
//                         content again, and a new file goes (lib/restore.cjs). Only the top
//                         checkout is put back, not a further repository in it. The call
//                         prints a line with those paths, after the fix of a failure, and a
//                         line "Could not restore: <paths>." for those that failed. The
//                         artifact folder and .qory are left as they are. With --folder
//                         <name>, on the fast track only, the app is that of ## Commands in
//                         <name>, started in the checkout of that folder, which is put back.
//   film pages --due --inputs <path> [--report <file>]
//                         takes no picture, on the fast track only. Its last line decides:
//                         "Pages: /orders /settings" lists the pages to film (pagesDue of
//                         lib/demo-evidence.cjs), and "Pages: none: <reason>." says that there
//                         is none. A picture is due for the approved criteria with the check
//                         Demo or Person: with no picture for the commit of HEAD, with a change
//                         that no commit has, or with an open finding that asks for new
//                         pictures. With no such criterion, it is due when the whole change has
//                         a screen file (changeScreens of verbs/screens.cjs). The line before
//                         the pages has the cause, "Picture due: ac-1, ac-2." or "Picture due: 1
//                         changed screen file.". It reads the open-findings.json beside
//                         --inputs. --report is the report of the developer in the running step.
//                         It pulls the build ledger, and with it index.json.
//   film pages --way start|end --inputs <path>
//                         takes no picture, on the fast track only, and prints the way that the
//                         session of workflow-implement-fast-track takes, as one line (wayOf).
//
// A call takes one scenario, and ends within CALL_MS of lib/budget.cjs, 585 s: the runner ends
// within RUN_BUDGET_MS, 535 s, 15 s more at the latest, and the encode takes ENCODE_MS, 35 s.
// film recode is a separate call, with the same CALL_MS for ffmpeg alone. The size is that of qory's rule for one version: the MP4 and
// the WebVTT file, each as base64, and an envelope of 16 KiB, at most 32 MiB.
// film <scenario> and film pages store nothing in Qory Apiary, write no demo evidence and no
// ledger row: the session pushes the files. Only film record writes demo evidence, to a file.
// In a session with qory.step_results, film record reads demo.json and <scenario>/failed.json
// from first/film/output/ there, and else from .film/.
// Exit 3 means that an input is missing, that ffmpeg or the browser is missing, or that the
// app, the browser or ffmpeg did not run. Exit 4 means that pass 1 left a film over the limit,
// or ran out of time, and kept its frames. Exit 5 means that the run failed in a step and kept
// what it recorded for demo-reviewer.
// The last line that starts with "Kind: " of a finding sorts its cause for the session: "Kind:
// outside" for one that no change to the repository repairs (no browser, no ffmpeg, a variable
// that the workspace lacks, ffmpeg out of time after film recode), and "Kind: setup" for one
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
const { PAGE_WIDTHS: WIDTHS, PAGES_FILE } = require('../lib/capture.cjs');
const { takeInputs, takeValue } = require('../lib/limits.cjs');
const { variablesOf } = require('../lib/replay.cjs');
const runLists = require('../lib/run-lists.cjs');
const { appStart } = require('../lib/runner.cjs');
const startOf = require('../lib/start.cjs');
const { ARTIFACTS_USAGE } = startOf;
const { SCHEMAS } = require('../lib/template.cjs');
const { INPUTS_USAGE } = require('./run.cjs');

const FOLDER = '.film';
const ID = /^scenario-[1-9][0-9]?$/;
const FRAME = /^f[0-9]{6}\.jpg$/;
const USAGE = 'Give film a scenario id, or recode, frames, todo, record, steps, result or pages ' +
  'with their arguments.';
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
// The files of a scenario that film steps copies to the output folder: the film, its captions,
// the pictures and failed.json; and the folder frames of film frames.
const KEPT = /^(scenario-[1-9][0-9]?(\.mp4|\.vtt|-step-[1-9][0-9]?\.png)|failed\.json)$/;
// The path of ffmpeg in the image of qory, which apt installs, and the name for the PATH.
const FFMPEG = ['/usr/bin/ffmpeg', 'ffmpeg'];
// The most time of ffmpeg, and the least: ffmpegLimitMs gives it what is left of CALL_MS.
const FFMPEG_MS = 90000;
const FFMPEG_LEAST_MS = 5000;
const FRAMES_PER_SECOND = 25;

// The size that qory accepts for one version: the files, each as base64 (ceil(n / 3) * 4
// bytes), plus an envelope of JSON, at most 32 MiB (runapi.MaxBody of qory). The film and its
// captions are the files of the version.
const VERSION_LIMIT = 32 * 1024 * 1024;
const ENVELOPE = 16 * 1024;
// The bytes of files that fit: (VERSION_LIMIT - ENVELOPE) / 4 * 3.
const FILES_BYTES = (VERSION_LIMIT - ENVELOPE) / 4 * 3;
// Pass 1 caps the bitrate so that the film takes at most this share of FILES_BYTES, and at
// most MOST_KBIT kbit/s, the rate that a film has when its frames stay still.
const SHARE = 0.8;
const MOST_KBIT = 1500;
// The file that keeps the frames of a film between film and film recode, and the file that
// keeps the step that a run failed in, for film frames and film record.
const CAPTURE_FILE = 'capture.json';
const FAILED_FILE = 'failed.json';
// The file with before of lib/capture.cjs, for film frames.
const BEFORE_FILE = 'before.json';
const CLASSES = ['product', 'script', 'setup'];
// The line of a report of demo-reviewer with the cause of the first failed step, and the most
// characters of the cause in the evidence, as its schema has it: a longer one is cut.
const CAUSE_LINE = /^(?:\*\*)?Cause:(?:\*\*)?[ \t]+(\S.*)$/;
const MAX_CAUSE = 2000;
// The line of a report of demo-reviewer with the step that shows a criterion.
const SHOWS_LINE = /^Shows (ac-[1-9][0-9]{0,3}): step ([1-9])\b/;
const RECORD_USAGE = 'Give film record a scenario id, then --review and --media, or --class ' +
  'and --cause.\nAdd --step <N> with --class and --cause to name the failed step.';

// rateCap returns the cap of pass 1 in kbit/s for a film of seconds: the rate at which the
// film takes SHARE of FILES_BYTES, at most MOST_KBIT.
function rateCap(seconds) {
  if (!(seconds > 0)) return MOST_KBIT;
  return Math.max(Math.min(MOST_KBIT, Math.floor(SHARE * FILES_BYTES * 8 / 1000 / seconds)), 1);
}

// passesOf returns the settings of the two passes for a film of seconds: pass 1 at 1280 x
// HEIGHT px with the CRF 28 and the cap, pass 2 at 960 x 540 px with the CRF 32 and half
// the cap.
const passesOf = (seconds) => [
  { crf: 28, kbit: rateCap(seconds), scale: `1280:${HEIGHT}` },
  { crf: 32, kbit: Math.max(Math.floor(rateCap(seconds) / 2), 1), scale: '960:540' }];

// ffmpegArguments returns the arguments of ffmpeg that make <id>.mp4.tmp from frames.txt, the
// list of frames, with the last frame held for hold seconds, in the setting { crf, kbit,
// scale } of a pass. With no setting it is pass 1 at the highest cap. pad puts the frame of a
// narrow window in the middle of 1280 px, with black bars at its sides. With -reinit_filter 0,
// ffmpeg keeps one filter graph when the size of the frames changes: a new graph starts fps and
// tpad again, which moves the times.
const ffmpegArguments = (id, hold,
  { crf, kbit, scale } = { crf: 28, kbit: MOST_KBIT, scale: `1280:${HEIGHT}` }) => [
  '-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-reinit_filter', '0',
  '-i', 'frames.txt', '-vf', `pad=1280:${HEIGHT}:(ow-iw)/2:eval=frame,` +
  `fps=${FRAMES_PER_SECOND},tpad=stop_mode=clone:stop_duration=${hold},scale=${scale},` +
  'format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-maxrate',
  `${kbit}k`, '-bufsize', `${2 * kbit}k`, '-movflags', '+faststart', '-an', '-f', 'mp4',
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

// captions returns the WebVTT file of script: one cue per step that began, from the start of
// the step to the start of the next, and the last to the end of the film. A film of a run that
// failed has the cues of the steps up to the failed one.
function captions(script, capture) {
  const cues = script.steps.slice(0, capture.starts.length).map((step, at) => {
    const start = capture.starts[at];
    const end = at + 1 < capture.starts.length ? capture.starts[at + 1] : capture.end;
    // shortcut: a title with & or < reaches the player as written, which may read it as markup.
    const times = `${stamp(start)} --> ${stamp(Math.max(end, start + 1))}`;
    return `${at + 1}\n${times}\n${step.title}`;
  });
  return `WEBVTT\n\n${cues.join('\n\n')}\n`;
}

// cuesOf returns { start, end } in ms of each cue of the WebVTT file text that captions wrote.
function cuesOf(text) {
  const ms = (clock) => {
    const [h, m, rest] = clock.split(':');
    return ((Number(h) * 60 + Number(m)) * 60 + Number(rest)) * 1000;
  };
  return [...text.matchAll(/^(\d\d:\d\d:\d\d\.\d{3}) --> (\d\d:\d\d:\d\d\.\d{3})$/gm)]
    .map((one) => ({ start: Math.round(ms(one[1])), end: Math.round(ms(one[2])) }));
}

// pictureTimes returns the times in ms of the two pictures of each step of cues: the start of
// the cue, and the frame before its end, at the start when the cue is shorter than a frame.
// The film has a frame at each multiple of FRAME_MS, and it can end on the last whole frame
// before the end of the last cue. A time after the start of the last frame has no frame, and
// ffmpeg then writes no picture, so the second time is the start of a frame.
const FRAME_MS = 1000 / FRAMES_PER_SECOND;
const pictureTimes = (cues) => cues.map((cue) => ({ start: cue.start,
  reached: Math.max(Math.floor((cue.end - FRAME_MS) / FRAME_MS) * FRAME_MS, cue.start) }));

module.exports = (lib) => {
  const { Context, DEMO_FILM, MAX_BYTES, MEDIA, Missing, acceptedScenarios, artifactFolder,
    boundedText, cleanLine, cut, isObject, liveIn, newestNamed, parseJson, plural, readFile,
    scenarios, schema, short, within, writeJson } = lib;
  const checks = require('../lib/preflight.cjs')(lib);
  const starts = startOf(lib);
  const { pull } = lib.lockReader;
  const { fetcher } = require('../lib/stored-locks.cjs')(lib);
  const { changeScreens } = require('./screens.cjs').facts(lib);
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
  // checks.serveOf does.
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
    return fast === undefined ? checks.serveOf(io, given, verb, 'record-demos') : fast;
  }

  // fastServe returns { command, url, cwd, fast } of the serve row and the line "App address:"
  // of ## Commands of the approved proposal on the fast track, which has no build plan, or
  // undefined on the standard track. It reads only a pinned folder, as readPlan finds the fast
  // track there, and throws Missing for a proposal with no serve command or no valid address.
  // On a demo surface whose address kind is none, url is null and the proposal has no address.
  // verb stops first in a review session and off the base, as checks.serveStart stops it. On
  // the fast track, film pages runs in the session that builds the change, and its stop in a
  // review session is the one line that this call gives serveStart as fast.
  function fastServe(io, given, verb) {
    const start = checks.serveStart(io, given, verb, 'record-demos', verb === 'film pages'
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

  // cleaned returns work(), and removes dir, the new folder of the call, when work throws, except
  // for an error with keep set, which leaves the frames of a run for another call.
  function cleaned(dir, work) {
    try {
      return work();
    } catch (error) {
      if (!error.keep) fs.rmSync(dir, { recursive: true, force: true });
      throw error;
    }
  }

  // lacking returns the Missing of missing, the result of a replay program on a machine that
  // lacks the tool of the demo surface, such as a browser.
  const lacking = (missing) => caused('outside', `${missing.fix.replace(/\.$/, '')}, then run ` +
    'preflight again.', missing.why);

  // toolOf throws, before a call makes its folder, the Missing of a machine that lacks the tool
  // that replay, the replay program of the demo surface, needs: the earlier folder stays.
  function toolOf(io, replay) {
    const { missing } = checks.toolCheck(io, replay);
    if (missing) throw lacking(missing);
  }

  // ended throws the Missing of a run that has no result, or of a machine that lacks the tool
  // of the demo surface, or returns the result run. again is the command that the fix repeats.
  // With late, a function that returns the Missing of a run whose START_MS ran out before the
  // browser started, that Missing is thrown for it.
  function ended(ran, serve, again, late) {
    if (ran.missing) throw lacking(ran.missing);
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

  // listFrames writes the list of frames of capture to dir, runs ffmpeg once on it in the
  // setting pass, and places <id>.mp4. A failed ffmpeg throws a Missing, with timedOut set when
  // it ran past limitMs, and leaves no list and no temporary film.
  function listFrames(io, dir, id, capture, ffmpeg, limitMs, pass) {
    const list = path.join(dir, 'frames.txt');
    const film = path.join(dir, `${id}.mp4`);
    try {
      fs.writeFileSync(list, concat(dir, capture), { flag: 'wx' });
      // The last frame lasts one frame by itself, and then stays until the end of the film.
      const hold = Math.max((capture.end - capture.frames[capture.frames.length - 1].at) / 1000 -
        1 / FRAMES_PER_SECOND, 0).toFixed(3);
      const made = childProcess.spawnSync(ffmpeg, ffmpegArguments(id, hold, pass), { cwd: dir,
        env: { PATH: io.env.PATH || '/usr/bin:/bin' }, encoding: 'utf8', timeout: limitMs,
        killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 });
      if (made.status !== 0) {
        const timedOut = Boolean(made.error && made.error.code === 'ETIMEDOUT');
        const why = timedOut ? `ffmpeg ran past its limit of ${Math.round(limitMs / 1000)} s`
          : String(made.stderr || '').trim().split('\n')[0] || (made.error
            ? made.error.code || made.error.message : `exit ${made.status}`);
        throw Object.assign(new Missing(`End the run: ffmpeg did not make the film of ${id}.\n` +
          `${short(why, 160)}`), { timedOut });
      }
      place(`${film}.tmp`, film);
    } catch (error) {
      fs.rmSync(`${film}.tmp`, { force: true });
      throw error;
    } finally {
      fs.rmSync(list, { force: true });
    }
  }

  // sizeOf returns the bytes that qory counts for <id>.mp4 and <id>.vtt of dir.
  const sizeOf = (dir, id) => encodedSize([`${id}.mp4`, `${id}.vtt`]
    .map((name) => fs.statSync(path.join(dir, name)).size));

  // limitOf returns the most bytes of one version: VERSION_LIMIT, or io.preflight.filmLimit,
  // which only a test sets.
  const limitOf = (io) => (io.preflight || {}).filmLimit || VERSION_LIMIT;

  // dropFrames removes the frames of capture and the file that keeps them from dir.
  function dropFrames(dir, capture) {
    for (const one of [path.join(dir, CAPTURE_FILE),
      ...capture.frames.map((frame) => path.join(dir, frame.file))]) {
      fs.rmSync(one, { force: true });
    }
  }

  // encode makes <scenario>.vtt, BEFORE_FILE and, in pass 1, <scenario>.mp4 in dir from the
  // frames of capture, which has the start of each of the begun steps: all steps of the script,
  // or the steps up to the failed one. The captions come first, so that film recode finds them
  // after a pass 1 that ran out of time. It keeps the frames, and returns the bytes that qory
  // counts for the version.
  function encode(io, dir, script, capture, ffmpeg, limitMs, begun = script.steps.length) {
    const id = script.scenario;
    if (!capture || capture.kind !== 'film' || !Array.isArray(capture.frames) ||
      !capture.frames.length || !Array.isArray(capture.starts) ||
      capture.starts.length !== begun || !Number.isFinite(capture.end)) {
      throw new Missing(`End the run: the runner stored no film of ${id}.\nIts result has no ` +
        'frames or no start of each step.');
    }
    const text = path.join(dir, `${id}.vtt`);
    fs.writeFileSync(`${text}.tmp`, captions(script, capture), { flag: 'wx' });
    place(`${text}.tmp`, text);
    if ((capture.before || []).length) {
      fs.writeFileSync(path.join(dir, BEFORE_FILE), JSON.stringify(capture.before));
    }
    listFrames(io, dir, id, capture, ffmpeg, limitMs, passesOf(capture.end / 1000)[0]);
    return sizeOf(dir, id);
  }

  // keep writes the frames of capture to the file that film recode reads in dir, and removes the
  // film that dir may hold.
  // shortcut: the frames of the film stay on disk between film and film recode, about 3.5 GB for
  // 35,000 frames, so a film over the limit needs that space in the artifact folder; replace it
  // with a lower rate in pass 1 when a run image has less space.
  function keep(dir, capture, id) {
    fs.writeFileSync(path.join(dir, CAPTURE_FILE), JSON.stringify({ end: capture.end,
      frames: capture.frames.map(({ file, at }) => ({ file, at })) }));
    fs.rmSync(path.join(dir, `${id}.mp4`), { force: true });
  }

  // over keeps the frames of capture in dir, without the film that is over the limit, and prints
  // the line that asks for pass 2. It returns 4.
  function over(io, dir, capture, id, size) {
    keep(dir, capture, id);
    io.print([`Run film recode ${id}.\nThe film of ${id} is ${mib(size)} MiB encoded, and the ` +
      `limit of one version is ${mib(limitOf(io))} MiB.`],
    `Kept the frames of ${id}: its film is over the size limit.`);
    return 4;
  }

  // slow keeps the frames as over does, for a pass 1 that ran past limitMs. film recode is its
  // retry, at a lower quality, so only a recode that runs out of time is a cause outside the
  // repository. It returns 4.
  function slow(io, dir, capture, id, limitMs) {
    keep(dir, capture, id);
    io.print([`Run film recode ${id}.\nffmpeg did not finish pass 1 of the film of ${id} ` +
      `within ${Math.round(limitMs / 1000)} s.`],
    `Kept the frames of ${id}: pass 1 ran out of time.`);
    return 4;
  }

  // recodeOf makes the film of scenario id again, from the frames that film kept in root: pass 2.
  // The call has the whole of CALL_MS for ffmpeg, so it needs no least time.
  function recodeOf(io, id, root = artifactFolder(io)) {
    const began = Date.now();
    const dir = path.join(root, FOLDER, id);
    const kept = path.join(dir, CAPTURE_FILE);
    let capture = null;
    try {
      if (!fs.lstatSync(path.join(root, FOLDER)).isDirectory() ||
        !fs.lstatSync(dir).isDirectory() || !regular(kept)) throw new Error('not kept');
      capture = JSON.parse(fs.readFileSync(kept, 'utf8'));
    } catch {
      capture = null;
    }
    if (!capture || !Array.isArray(capture.frames) || !capture.frames.length ||
      !capture.frames.every((frame) => frame !== null && typeof frame === 'object') ||
      !Number.isFinite(capture.end) || !regular(path.join(dir, `${id}.vtt`))) {
      throw new Missing(`Run film ${id}, then run film recode ${id} again.\n${path.join(FOLDER,
        id)} has no frames that film kept.`);
    }
    const ffmpeg = findBrowser(io.env, (io.preflight || {}).ffmpegs || FFMPEG);
    if (!ffmpeg) {
      throw caused('outside', 'Add ffmpeg to the dev container, then run film recode again.',
        `Install ffmpeg: the film of ${id} needs it.`);
    }
    const [, pass] = passesOf(capture.end / 1000);
    const limitMs = ffmpegMs(io, CALL_MS - (Date.now() - began));
    try {
      listFrames(io, dir, id, capture, ffmpeg, limitMs, pass);
    } catch (error) {
      if (!error.timedOut) throw error;
      // The frames stay, so that another call can run film recode again.
      throw caused('outside', `Give the dev container more CPU, then run film recode ${id} ` +
        'again.', `ffmpeg did not finish pass 2 of the film of ${id} within ` +
        `${Math.round(limitMs / 1000)} s, after pass 1 did not fit or did not finish.`);
    }
    const size = sizeOf(dir, id);
    if (size > limitOf(io)) {
      fs.rmSync(dir, { recursive: true, force: true });
      io.print([`Shorten the waits of ${id} or split it in Shape.\nThe film of ${id} is ` +
        `${mib(size)} MiB encoded after pass 2, and the limit of one version is ` +
        `${mib(limitOf(io))} MiB.`], 'Stored no film: it is over the size limit.');
      return 1;
    }
    dropFrames(dir, capture);
    io.print([], `Filmed ${id} again at 960 x 540 px, ${mib(size)} MiB encoded, in ` +
      `${path.join(FOLDER, id, `${id}.mp4`)}, with the captions ${id}.vtt.`);
    return 0;
  }

  // failed ends a run that failed. A run that failed in a step after step 1 began keeps what it
  // recorded up to that step, for demo-reviewer: the film of the steps up to it, with no size
  // limit because the session pushes none, or the pictures of the steps before it, and the
  // file failed.json with the step and the reason. It prints the finding and returns 5. A run
  // with nothing recorded, a sign-in that failed and a variable with no value store nothing:
  // they print the finding of failure and return 1. A capture that the runner could not write for
  // the disk (lost) and an encode that ran out of time are causes outside the repository: they
  // throw a Missing with "Kind: outside", and the encode keeps its frames.
  // shortcut: a film of a failed run that ffmpeg cannot encode for another reason than time
  // stores nothing, so the session records the step with the class script, with no frame;
  // replace it with the frames themselves when demo-reviewer can read them.
  function failed(io, { dir, id, kind, script, run, ffmpeg, began }) {
    const what = kind === 'film' ? 'film' : 'pictures';
    const recorded = run.capture ? (kind === 'film' ? run.capture.frames : run.capture.files) : [];
    const none = () => {
      fs.rmSync(dir, { recursive: true, force: true });
      return failure(io, run, what, `film ${id}`);
    };
    if (run.step === 0 || run.variable) return none();
    if (run.lost) {
      throw caused('outside', 'Give the dev container more disk space, then run film ' +
        `${id} again.`, `The runner could not write the ${what} of ${id} that it took before ` +
        `step ${run.step}: ${cut(String(run.lost), 160)}.`);
    }
    if (!Array.isArray(recorded) || !recorded.length) return none();
    fs.writeFileSync(path.join(dir, FAILED_FILE), JSON.stringify({ step: run.step, why: run.why }));
    if (kind === 'film') {
      const limitMs = ffmpegMs(io, ffmpegLimitMs(Date.now() - began));
      try {
        encode(io, dir, script, run.capture, ffmpeg, limitMs, run.step);
      } catch (error) {
        if (!(error instanceof Missing)) throw error;
        if (!error.timedOut) return none();
        keep(dir, run.capture, id);
        throw Object.assign(caused('outside', 'Give the dev container more CPU, then run film ' +
          `${id} again.`, `ffmpeg did not finish the film of ${id} up to step ${run.step} ` +
          `within ${Math.round(limitMs / 1000)} s.`), { keep: true });
      }
      dropFrames(dir, run.capture);
    }
    io.print([`Start demo-reviewer on step ${run.step} of ${id}, then record it.\n${run.why}.`],
      kind === 'film' ? `Filmed ${id} up to step ${run.step}: it failed in step ${run.step}.`
        : `Took ${plural(recorded.length, 'picture')} of ${id} before step ${run.step}: it ` +
          `failed in step ${run.step}.`);
    return 5;
  }

  // failedOf returns { step, why } of the file that failed wrote in dir, or null when dir has
  // none or it cannot be read.
  function failedOf(dir) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dir, FAILED_FILE), 'utf8'));
      return isObject(data) && Number.isInteger(data.step) ? data : null;
    } catch {
      return null;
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
    return shoot(io, root, { id, serve, script, film: true, pictures: false,
      highlight: sessionHighlight(io) });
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
  // film or its pictures in .film/<id>/ of root: a film with film, else the evidence of the
  // script. A film draws its click rings in highlight, as highlightOf of lib/browser.cjs takes
  // it.
  function shoot(io, root, { id, serve, script, film, pictures, highlight }) {
    const began = Date.now();
    const keyFix = `Remove the key from the demo scripts, then run film ${id} again.`;
    checks.typedKey(io, script, keyFix);
    const kind = film ? 'film' : script.evidence;
    const arrow = kind === 'film'
      ? script.steps.findIndex((one) => one.title.includes('-->')) : -1;
    if (arrow >= 0) {
      // The title is the demo scenario's, so the script is at fault, and the session records the
      // step with the class script.
      io.print([`Change the Action of step ${arrow + 1} in the demo scenario so it has no ` +
        `"-->", then film it again.\nA cue of ${id}.vtt cannot hold "-->", which ends the cue ` +
        'in a player.'], `Stored no film: it failed in step ${arrow + 1}.`);
      return 1;
    }
    const ffmpeg = kind === 'film'
      ? findBrowser(io.env, (io.preflight || {}).ffmpegs || FFMPEG) : null;
    if (kind === 'film' && !ffmpeg) {
      throw caused('outside', 'Add ffmpeg to the dev container, then run film again.',
        `Install ffmpeg: the film of ${id} needs it.`);
    }
    const { replay } = lib.surfaceOf(io.plugin, 'film');
    toolOf(io, replay);
    const dir = freshFolder(root, id);
    return cleaned(dir, () => {
      const capture = { kind, dir, name: id, pictures,
        ...(kind === 'film' ? { highlight: highlightOf(highlight) } : {}) };
      const shorter = { ...io, preflight: { ...io.preflight,
        maxMs: Math.min((io.preflight || {}).maxMs || RUN_BUDGET_MS, RUN_BUDGET_MS) } };
      const again = kind === 'film' ? 'film it' : 'run it';
      const ran = checks.runScript(shorter, root, { serve, script, capture, keyFix, replay });
      const run = ended(ran, serve,
        `film ${id}`, () => new Missing(`Shorten the sign-in steps of ${id}.json, or make the ` +
          `app start faster, then ${again} again.\nThe ${START_MS / 1000} s for the app ` +
          'start, the sign-in and the browser ran out before the browser started.'));
      if (!run.ok) return failed(io, { dir, id, kind, script, run, ffmpeg, began });
      if (kind === 'film') {
        const limitMs = ffmpegMs(io, ffmpegLimitMs(Date.now() - began));
        let size;
        try {
          size = encode(io, dir, script, run.capture, ffmpeg, limitMs);
        } catch (error) {
          if (error.timedOut) return slow(io, dir, run.capture, id, limitMs);
          throw error;
        }
        if (size > limitOf(io)) return over(io, dir, run.capture, id, size);
        dropFrames(dir, run.capture);
        io.print([], `Filmed ${id}: ${plural(script.steps.length, 'step')} in ` +
          `${path.join(FOLDER, id, `${id}.mp4`)}, with the captions ${id}.vtt` +
          `${pictures ? ', and a picture after each step' : ''}.`);
      } else {
        io.print([], `Took ${plural(run.capture.files.length, 'picture')} of ${id} in ` +
          `${path.join(FOLDER, id)}/, one for each step.`);
      }
      return 0;
    });
  }

  // beforeOf returns the entries { step, action, at } of BEFORE_FILE in dir, the folder of the
  // film of scenario id, or none with no such file.
  function beforeOf(dir, id) {
    const file = path.join(dir, BEFORE_FILE);
    if (!regular(file)) return [];
    let list = null;
    try {
      list = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      // The check below refuses it.
    }
    const whole = (value) => Number.isSafeInteger(value) && value > 0;
    if (!Array.isArray(list) || !list.every((one) => isObject(one) && whole(one.step) &&
      whole(one.action) && Number.isFinite(one.at))) {
      throw new Missing('End the run: the film has a list of pictures that cannot be read.\n' +
        `${path.join(FOLDER, id, BEFORE_FILE)} has an entry that is no step, action and time.`);
    }
    return list;
  }

  // framesOf takes the pictures of each step of the film of scenario id in root: the two of
  // pictureTimes, and between them one for each entry of BEFORE_FILE. That one is a JPEG, as a
  // step can have 19 and qory takes at most 64 MiB from the output folder of film steps.
  function framesOf(io, id, root = artifactFolder(io)) {
    const dir = path.join(root, FOLDER, id);
    const film = path.join(dir, `${id}.mp4`);
    const vtt = path.join(dir, `${id}.vtt`);
    if (!regular(film) || !regular(vtt)) {
      throw new Missing(`Run film ${id}, then run film frames ${id} again.\n${path.join(FOLDER, id)} ` +
        `has no ${id}.mp4 and ${id}.vtt.`);
    }
    const ffmpeg = findBrowser(io.env, (io.preflight || {}).ffmpegs || FFMPEG);
    if (!ffmpeg) {
      throw caused('outside', 'Add ffmpeg to the dev container, then run film frames again.',
        `No ffmpeg exists on this machine, and ${id} has a film.`);
    }
    const times = pictureTimes(cuesOf(fs.readFileSync(vtt, 'utf8')));
    const before = beforeOf(dir, id);
    const folder = path.join(dir, 'frames');
    fs.rmSync(folder, { recursive: true, force: true });
    fs.mkdirSync(folder);
    const lines = [];
    const stopped = failedOf(dir);
    if (stopped) {
      lines.push(`The run failed in step ${stopped.step}: ${short(String(stopped.why), 300)}.`);
    }
    times.forEach((time, at) => {
      const names = [['start.png', time.start],
        ...before.filter((one) => one.step === at + 1)
          .map((one) => [`before-${one.action}.jpg`, one.at]),
        ['reached.png', time.reached]].map(([which, ms]) => {
        const name = `step-${at + 1}-${which}`;
        const made = childProcess.spawnSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error',
          '-ss', (ms / 1000).toFixed(3), '-i', film, '-frames:v', '1', '-q:v', '3',
          path.join(folder, name)],
        { env: { PATH: io.env.PATH || '/usr/bin:/bin' }, encoding: 'utf8',
          timeout: FFMPEG_LEAST_MS * 6, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 });
        if (made.status !== 0 || !regular(path.join(folder, name))) {
          throw new Missing(`End the run: ffmpeg did not take ${name} of ${id}.\n` +
            `${short(String(made.stderr || '').trim().split('\n')[0] || 'no picture', 160)}`);
        }
        return `${name} at ${Math.round(ms)} ms`;
      });
      lines.push(`Step ${at + 1}: ${names.join(', ')}.`);
    });
    io.print(lines, `Took ${plural(times.length * 2 + before.length, 'picture')} of ${id} in ` +
      `${path.join(FOLDER, id, 'frames')}/, two for each step` +
      `${before.length ? ' and one before each later click, scroll and open' : ''}.`);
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
      // A scenario that failed in the setup is filmed again, whatever the commit: a product or
      // script fault stands as the verdict of that commit.
      if (!evidence || evidence.commit !== head || !isObject(evidence.script) ||
        evidence.script.version !== context.counted('demo-script', id) ||
        (evidence.verdict === 'failed' && evidence.class === 'setup')) return true;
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
    const reviewed = got.review !== undefined && got.media !== undefined &&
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
  // criterion of a line "Shows" to its step, one of the count steps. With stopped, the step that
  // the run failed in, the report fails that step and does not reach the later ones.
  function reviewOf(file, count, stopped) {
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
      if (shown && Number(shown[2]) <= count) shows.set(shown[1], Number(shown[2]));
      if (cause === undefined) cause = (CAUSE_LINE.exec(line.trimEnd()) || [])[1];
    }
    const failed = steps.filter((one) => one.verdict === 'failed');
    if (steps.length !== count) {
      return { problem: 'Give the report one line for each step, in order.\nThe forms are ' +
        '"Step <N>: passed", "Step <N>: failed: <the finding>" and "Step <N>: not-reached". ' +
        `The script has ${plural(count, 'step')}, and the report has ` +
        `${plural(steps.length, 'such line')}.` };
    }
    if (failed.some((one) => !one.finding) || (failed.length && !klass)) {
      return { problem: 'Give each failed step a finding and the report a class line.\n' +
        'The forms are "Class: product", "Class: script" and "Class: setup". The report lacks ' +
        'one of them.' };
    }
    if (stopped && (stopped > steps.length || steps[stopped - 1].verdict !== 'failed' ||
      steps.slice(stopped).some((one) => one.verdict !== 'not-reached'))) {
      return { problem: `Report step ${stopped} as failed and each later step as not-reached.\n` +
        `The run failed in step ${stopped}.` };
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
  // part in it. steps has { start_ms, reached_ms } of each step that began.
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
    const version = new Context(root, 'check', io.home).counted('demo-script', id);
    const step = stepFilm(io, 'film record');
    const dir = step ? path.join(step, 'output') : path.join(root, FOLDER);
    const stopped = failedOf(path.join(dir, id));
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
      const reviewed = reviewOf(path.resolve(io.cwd, given.review), script.steps.length,
        stopped && stopped.step);
      if (reviewed.problem) {
        io.print([reviewed.problem], 'Wrote no demo evidence.');
        return 1;
      }
      ({ steps, klass, cause, shows } = reviewed);
      verdict = steps.every((one) => one.verdict === 'passed') ? 'passed' : 'failed';
      part = partOf(dir, id);
      if (!part) {
        io.print([`Record ${id} with --class and --cause.\nThe film has no part of ${id}.`],
          'Wrote no demo evidence.');
        return 1;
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
      ...(criteria.length ? { shows: criteria.map((criterion) => ({ criterion,
        ...(shows.has(criterion) ? { step: shows.get(criterion) } : {}) })) } : {}),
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

  // copyFilm copies the files of KEPT and the folder frames from from, the folder of a scenario
  // in .film, to to. The frames of the capture stay: qory counts each file of the output
  // folder against its 64 MiB.
  function copyFilm(from, to) {
    if (!fs.existsSync(from)) return;
    fs.mkdirSync(to, { recursive: true });
    for (const name of fs.readdirSync(from)) {
      if (name === 'frames') {
        fs.cpSync(path.join(from, name), path.join(to, name), { recursive: true });
      } else if (KEPT.test(name)) {
        fs.copyFileSync(path.join(from, name), path.join(to, name));
      }
    }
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
        // Each scenario gets a film, and one with the evidence pictures its pictures too, so
        // that record-demos has the film of a step that a picture cannot show.
        let got = printed(io, () => shoot({ ...io, env }, work, { id, serve, script, film: true,
          pictures: script.evidence === 'pictures', highlight }));
        if (got.status === 4) got = printed(io, () => recodeOf(io, id, work));
        if ([0, 5].includes(got.status)) {
          const frames = printed(io, () => framesOf(io, id, work));
          if (frames.status !== 0) got = frames;
        }
        copyFilm(path.join(work, FOLDER, id), path.join(output, id));
        results.push({ scenario: id, status: got.status, output: got.output });
      }
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
    writeJson(path.join(io.cwd, STEP_RESULT), { scenarios: results }, 'the working folder');
    io.print([], `Filmed ${plural(results.length, 'demo scenario')} in ${output}.`);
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
    const app = appStart(path.dirname(path.dirname(folder)), 'first');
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
    if (!one || !Number.isInteger(one.status) || typeof one.output !== 'string') {
      throw new Missing(`End the run: the step film left no result for ${id}.\nIts log is ` +
        `${path.join(folder, 'log')}.`);
    }
    io.out.write(one.output);
    if ([0, 5].includes(one.status)) io.out.write(showsLines(io, id));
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

  // dueState returns what dueOf and wayOf read: shown, due and paths of pagesDue, steps, the
  // rows of the build ledger, heads of headsOf, round of readRound, commit, the head of the
  // working folder, and commits, the start commits. report is the path of --report, or
  // undefined, and flag the flag that asks.
  function dueState(io, given, verb, flag, report) {
    if (starts.runTrack(io, verb) !== lib.TRACK_LISTS.track) {
      throw new Missing(`Give film pages ${flag} only on the fast track.\nThe standard track ` +
        'films its demo scenarios.');
    }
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
    // A page outside the App address would fail the whole film. With no serve row or no
    // address, film pages gives the cause.
    let address = null;
    try {
      const serve = fastServe(io, given, verb);
      if (serve) address = serve.url;
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
    }
    const round = lib.readRound(path.resolve(io.cwd, given.inputs), io.registry().finding_kinds);
    const context = new Context(pull(io, 'build-ledger', null, verb), 'check', io.home);
    const heads = starts.headsOf(io, verb);
    const pages = lib.pagesDue(context, context, {
      live: launched ? lib.liveIn(launched.text) : [], commit: changed ? null : commit,
      report: report === undefined ? null
        : readFile(path.resolve(io.cwd, report), 'the report of the developer'),
      heads, findings: round ? round.findings : [], run: lib.runId(io, verb),
      inside: (page) => address === null || within(page, address) });
    return { ...pages, steps: lib.stepsOf(context), heads, round, commit,
      commits: read.commits };
  }

  // dueOf is film pages --due.
  function dueOf(io, given, { report }) {
    const verb = 'film pages';
    const { shown, due, paths, steps, commits } = dueState(io, given, verb, '--due', report);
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
    if (!why && !paths.length) why = 'no criterion and no report has the address of a page';
    if (!why) io.out.write(`Picture due: ${cause}.\n`);
    io.print([], `Pages: ${why ? `none: ${why}.` : paths.join(' ')}`);
    return 0;
  }

  // wayOf is film pages --way: it prints the way that the session takes, from the records that
  // the session would else weigh. At the start, with no step begun:
  // - "Way: build" when the change is not built, that is, no done row small-change stands in the
  //   build ledger, or when a point of feedback or a finding is left to build. With a finding
  //   on a criterion whose picture is due, it is also the way when the newest done step of the
  //   commit is of an earlier run and pushed no picture: the address of the page may be wrong,
  //   and only a developer corrects it;
  // - "Way: pictures" when only the picture of a criterion is due, and a page has its address. A
  //   finding on such a criterion is no more to build, nor is one of a reviewer of the report,
  //   report-<role>, beside it;
  // - "Way: report" when nothing is due.
  // At the end, after the steps, "Way: pictures" when a picture is due and each step replayed,
  // so that this session filmed nothing; else "Way: submission".
  function wayOf(io, given, moment) {
    const verb = 'film pages';
    const { due, paths, steps, heads, round, commit } = dueState(io, given, verb, '--way');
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
    if (!built || lib.openFixes(context, lib.storedFeedback(context), heads).length) {
      return tell('build');
    }
    const findings = round ? [...round.findings, ...round.accepted] : [];
    if (!findings.length) return tell(pictures ? 'pictures' : 'report');
    const onDue = (one) => one.source.kind === 'criterion' &&
      due.some(({ id }) => id === one.source.name);
    const last = steps.findLast((one) => one.workflow === 'implement-fast-track' &&
      one.state === 'done');
    const missed = last && last.run !== run && last.commit === commit &&
      !(last.pushed || []).some(({ type, name }) => type === 'screenshot' && name === 'pages');
    return tell(pictures && !missed && findings.some(onDue) && findings.every((one) => onDue(one) ||
      one.from.startsWith('report-')) ? 'pictures' : 'build');
  }

  // pagesOf takes the pictures of the pages that paths open.
  function pagesOf(io, paths, given) {
    const root = artifactFolder(io);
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
    const first = checks.demoScripts(root, io)[0];
    const script = { scenario: 'pages', setup: first ? first.setup : [], steps: paths.map(
      (url) => ({ actions: [{ do: 'open', url }] })) };
    const keyFix = 'Remove the key from the demo scripts, then run film pages again.';
    checks.typedKey(io, script, keyFix);
    const { replay } = lib.surfaceOf(io.plugin, 'film pages');
    toolOf(io, replay);
    const dir = freshFolder(root, 'pages');
    // On the fast track the commit of the change comes after the pictures, so what the app
    // writes in the checkout is put back; the line of those paths follows the other lines.
    const top = serve.fast ? serve.cwd : null;
    const before = top ? restorer.changes(io.env, top, root, true) : null;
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
      const capture = { kind: 'pages', dir, name: 'pages', widths: WIDTHS };
      let ran;
      try {
        ran = checks.runScript(io, root, { serve, script, capture, keyFix, replay });
      } catch (error) {
        if (before) restored = restorer.putBack(io.env, top, root, before);
        throw told(error);
      }
      if (before) restored = restorer.putBack(io.env, top, root, before);
      let run;
      try {
        run = ended(ran, serve, 'film pages');
      } catch (error) {
        throw told(error);
      }
      if (!run.ok) {
        fs.rmSync(dir, { recursive: true, force: true });
        return failure(io, run, 'pictures of pages', 'film pages', restored);
      }
      // A page that answers with an error is no proof: it has no picture and one line.
      const refused = run.capture.refused || [];
      const errors = refused.map((one) => `Check ${short(paths[one.step - 1], 50)} against the ` +
        `app: it answered ${one.status}.`);
      const taken = paths.filter((one, at) => !refused.some(({ step }) => step === at + 1));
      if (!taken.length) {
        fs.rmSync(dir, { recursive: true, force: true });
        if (restored) errors.push(`${errors.pop()}\n${restored}`);
        io.print(errors, 'Took no pictures of pages.');
        return 1;
      }
      // On the fast track, report-build --fast lists the pages of this file whose pictures
      // exist.
      if (serve.fast) writeJson(path.join(dir, PAGES_FILE), { paths: taken });
      const took = `Took ${plural(run.capture.files.length, 'picture')} of ` +
        `${plural(taken.length, 'page')} in ${path.join(FOLDER, 'pages')}/ at ` +
        `${WIDTHS.join(', ')} px: pages-<N>-<width>.png is the Nth path` +
        `${errors.length ? ` of ${taken.join(' ')}` : ''}.`;
      io.out.write(errors.map((line) => `${line}\n`).join(''));
      if (restored) io.out.write(`${restored}\n`);
      io.print([], took);
      return 0;
    });
  }

  return {
    film: {
      usage: ['film <scenario> [--inputs <path>] [--artifacts <folder>]',
        'film recode <scenario>', 'film frames <scenario>', 'film todo',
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
        if (['recode', 'frames', 'result'].includes(first) && paths.length === 1 &&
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
        if (first === 'recode') return recodeOf(io, paths[0]);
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
module.exports.cuesOf = cuesOf;
module.exports.pictureTimes = pictureTimes;
module.exports.passesOf = passesOf;
module.exports.encodedSize = encodedSize;
module.exports.stamp = stamp;
