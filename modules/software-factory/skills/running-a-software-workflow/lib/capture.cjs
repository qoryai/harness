// What the runner of lib/preflight-run.cjs stores while it replays the steps of a demo script
// in a Page of lib/browser.cjs, as the verb film (verbs/film.cjs) asks. The window starts at
// 1280 x HEIGHT px of lib/browser.cjs, and every file goes to the folder dir, which the verb
// made new.
// - film: frames of the page as JPEG files f<N>.jpg, from the start of step 1. The sign-in
//   runs before, so no frame has it. finish returns { kind, frames, starts, end }: the
//   time of each frame, the start of each step and the end of the film, in ms from the start
//   of step 1. Each step ends HOLD_MS after its last action, so that its result shows. The
//   film ends HOLD_MS after its last frame. Each click of the steps draws the cursor and a
//   ring in highlight, as showMarks of lib/browser.cjs draws them. Before each click,
//   scroll and open of a step but its first action, the film shows the page for BEFORE_MS more,
//   so that it has what the action can hide, and before of finish has { step, action, at }, a
//   time in that part of the film. waits of finish has each time { from, to } in which the app
//   had not answered while the player only waited, for cut of lib/film-cut.cjs.
// - pages: with widths, the PNG pages-<N>-<width>.png of the whole page after each step, from
//   its top to its end, at each width, then at the width of the window again. Before each, the
//   images of the page get up to imagesMs to load (showImages of lib/browser.cjs). A page whose
//   HTTP status is REFUSED or more gets no picture and no number <N>: finish returns it in
//   refused, as { step, status }. So it does with a page that refuse(place, why, outside,
//   action) of the runner names, as it did not open or stopped answering, or that left the app,
//   as { step, why, outside, action }: refuse removes the pictures that the page has already, and
//   action is the name of the action that failed, when that is not the open of the page. A
//   page after the first is not begun when it may not end by until, a time as Date.now returns
//   it, or when the page before it tried to open another origin, which the Page never forgets:
//   begin then returns false, and reached of finish has the number of the pages begun.
// A capture throws for a file that cannot be written, or for a page that cannot take a picture.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const WIDTH = 1280;
// The widths in px of the pictures of pages, narrowest first: a phone, a tablet and the window.
const PAGE_WIDTHS = [360, 768, WIDTH];
// The file beside the pictures of pages: { pages }, the { path, name, files } of each page that
// lacks a picture, as namedPages of lib/page-names.cjs names them. files, when it is there, is
// the names of the pictures that the stage has already, and why the reason of a page with none.
const PAGES_FILE = 'pages.json';
// The most files of one version of the standard type screenshot in Qory Apiary.
const SCREENSHOT_MOST_FILES = 10;
// The most bytes of all files of one version of screenshot together.
const SCREENSHOT_MOST_BYTES = 10 * 1024 * 1024;
const HOLD_MS = 1000;
// Four frames of the film: at of before is the second, so a film that is a frame off still
// shows the page there.
const BEFORE_MS = 160;
const REFUSED = 400;
const FRAMES_PER_SECOND = 25;

const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

const frameName = (number) => `f${String(number).padStart(6, '0')}.jpg`;

// put writes data to a new file of dir: it fails for a name that exists, a link included.
const put = (dir, file, data) => fs.writeFileSync(path.join(dir, file), data, { flag: 'wx' });

async function startFilm(page, dir, { highlight }) {
  const frames = [];
  const starts = [];
  const before = [];
  let t0 = 0;
  let stop = null;
  const frame = (data) => {
    const file = frameName(frames.length + 1);
    put(dir, file, data);
    frames.push({ file, at: Date.now() - t0 });
  };
  return {
    async begin(place) {
      page.before = async (action) => {
        frame(await page.screenshot('jpeg', { marks: true }));
        before.push({ step: place + 1, action, at: frames[frames.length - 1].at + BEFORE_MS / 4 });
        await sleep(BEFORE_MS);
      };
      if (place > 0) {
        starts.push(Date.now() - t0);
        return;
      }
      page.showMarks(highlight);
      const first = await page.screenshot('jpeg', { marks: true });
      t0 = Date.now();
      starts.push(0);
      frame(first);
      frames[0].at = 0;
      stop = await page.screencast(frame);
    },
    async end() {
      await sleep(HOLD_MS);
    },
    async stop() {
      const done = stop;
      stop = null;
      if (done) await done();
    },
    async finish() {
      await this.stop();
      frame(await page.screenshot('jpeg', { marks: true }));
      frames.sort((a, b) => a.at - b.at);
      const waits = page.waits().map(([from, to]) => ({ from: Math.max(from - t0, 0),
        to: to - t0 })).filter(({ from, to }) => from < to);
      return { kind: 'film', frames, starts, before, waits,
        end: frames[frames.length - 1].at + HOLD_MS };
    },
  };
}

function startPages(page, dir, { widths, imagesMs, pageMs, until }) {
  const files = [];
  const refused = [];
  let reached = 0;
  // The number of files before those of the page.
  let from = 0;
  return {
    async begin(place) {
      if (place > 0 && (page.outside || Date.now() + pageMs > until)) return false;
      reached = place + 1;
      from = files.length;
      await page.watchImages();
      return true;
    },
    async end(place) {
      const status = await page.status();
      if (status >= REFUSED) {
        refused.push({ step: place + 1, status });
        return;
      }
      const number = place + 1 - refused.length;
      for (const width of widths) {
        await page.resize(width);
        await page.showImages(imagesMs);
        const file = `pages-${number}-${width}.png`;
        put(dir, file, await page.screenshot('png', { whole: true }));
        files.push(file);
      }
      await page.resize(WIDTH);
      // A frame or a new window of another origin leaves the page as it is, but after a script
      // that sent the page itself there, the pictures show no page of the app.
      if (page.outside && await page.evaluate('location.origin') !== page.origin) {
        this.refuse(place, `the page opened ${page.outside}, outside the app`, page.outside);
      }
    },
    refuse(place, why, outside, action) {
      for (const file of files.splice(from)) fs.rmSync(path.join(dir, file));
      refused.push({ step: place + 1, why, outside, action });
    },
    async stop() {},
    async finish() {
      return { kind: 'pages', files, refused, reached };
    },
  };
}

// capture returns { begin(place), end(place), stop(), finish() } for page. begin runs before
// the actions of step place + 1, end after them, and stop ends a film that did not finish. For
// pages it also has refuse, for a page that did not open or stopped answering.
// spec is { kind: 'film' | 'pages', dir, widths, imagesMs, pageMs, until, highlight }: widths are
// the widths of pages, imagesMs the most time for the images of one picture of a page, pageMs the
// most time of a page, until the end of the time for pages, and highlight the colour of the click
// rings of a film.
function capture(page, spec) {
  return spec.kind === 'film' ? startFilm(page, spec.dir, spec)
    : startPages(page, spec.dir, spec);
}

// spansOf returns { start, end } in ms of each step of capture: from its start to
// the start of the next, and the last to the end of the film.
const spansOf = ({ starts, end }) => starts.map((start, at) => (
  { start, end: at + 1 < starts.length ? starts[at + 1] : end }));

// pictureTimes returns the times in ms of the two pictures of each step of cues: the start of
// the cue, and the frame before its end, at the start when the cue is shorter than a frame.
// The film has a frame at each multiple of FRAME_MS, and it can end on the last whole frame
// before the end of the last cue. A time after the start of the last frame has no frame, and
// ffmpeg then writes no picture, so the second time is the start of a frame.
const FRAME_MS = 1000 / FRAMES_PER_SECOND;
const pictureTimes = (cues) => cues.map((cue) => ({ start: cue.start,
  reached: Math.max(Math.floor((cue.end - FRAME_MS) / FRAME_MS) * FRAME_MS, cue.start) }));

// shotsOf returns the pictures of each step of capture, { step, name, at, file } each: the two of
// pictureTimes, and between them one for each entry of before. file is a frame of the capture.
// The times are those of the capture, before the cut, so no change of the film changes a picture.
function shotsOf(capture) {
  const { frames, before = [] } = capture;
  return pictureTimes(spansOf(capture)).flatMap((time, at) => [
    { step: at + 1, name: 'start.png', at: time.start },
    ...before.filter((one) => one.step === at + 1)
      .map((one) => ({ step: at + 1, name: `before-${one.action}.jpg`, at: one.at })),
    { step: at + 1, name: 'reached.png', at: time.reached }])
    .map((one) => ({ ...one, file: (frames.findLast((frame) => frame.at <= one.at) ||
      frames[0]).file }));
}

module.exports = {
  FRAME_MS, FRAMES_PER_SECOND, HOLD_MS, PAGE_WIDTHS, PAGES_FILE, SCREENSHOT_MOST_BYTES,
  SCREENSHOT_MOST_FILES, capture, pictureTimes, shotsOf, spansOf,
};
