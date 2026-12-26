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
//   time in that part of the film. waits of finish has each time { from, to } in which the app had not
//   answered while the player only waited, for cut of lib/film-cut.cjs. With pictures, it also
//   takes the PNG <name>-step-<N>.png of the page after each step, without the marks, and
//   finish returns them as files.
// - pictures: the PNG <name>-step-<N>.png of the page HOLD_MS after the last action of each step.
// - pages: with widths, the PNG pages-<N>-<width>.png of the whole page after each step, from
//   its top to its end, at each width, then at the width of the window again. Before each, the
//   images of the page get up to imagesMs to load (showImages of lib/browser.cjs). A page whose
//   HTTP status is REFUSED or more gets no picture and no number <N>: finish returns it in
//   refused, as { step, status }.
// A capture throws for a file that cannot be written, or for a page that cannot take a picture.
// Use diskFault to tell the first from the second.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const WIDTH = 1280;
// The widths in px of the pictures of pages, narrowest first: a phone, a tablet and the window.
const PAGE_WIDTHS = [360, 768, WIDTH];
// The file of film pages beside the pictures of pages: { paths }, the Nth path for page N.
const PAGES_FILE = 'pages.json';
// The most files of one version of the standard type screenshot in Qory Apiary, and so the
// most pages whose pictures at every width of PAGE_WIDTHS fit one version.
const SCREENSHOT_MOST_FILES = 10;
// The most bytes of all files of one version of screenshot together.
const SCREENSHOT_MOST_BYTES = 10 * 1024 * 1024;
const MOST_PAGES = Math.floor(SCREENSHOT_MOST_FILES / PAGE_WIDTHS.length);
const HOLD_MS = 1000;
// Four frames of the film: at of before is the second, so a film that is a frame off still
// shows the page there.
const BEFORE_MS = 160;
const REFUSED = 400;

const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

const frameName = (number) => `f${String(number).padStart(6, '0')}.jpg`;

// put writes data to a new file of dir: it fails for a name that exists, a link included.
const put = (dir, file, data) => fs.writeFileSync(path.join(dir, file), data, { flag: 'wx' });

async function startFilm(page, dir, { name: scenario, pictures, highlight }) {
  const frames = [];
  const files = [];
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
    async end(place) {
      await sleep(HOLD_MS);
      if (!pictures) return;
      const file = `${scenario}-step-${place + 1}.png`;
      put(dir, file, await page.screenshot());
      files.push(file);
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
        end: frames[frames.length - 1].at + HOLD_MS,
        ...(pictures ? { files } : {}) };
    },
  };
}

function startPictures(page, dir, { kind, name: scenario, widths, imagesMs }) {
  const files = [];
  const refused = [];
  return {
    async begin() {
      if (kind === 'pages') await page.watchImages();
    },
    async end(place) {
      if (kind !== 'pages') {
        await sleep(HOLD_MS);
        const file = `${scenario}-step-${place + 1}.png`;
        put(dir, file, await page.screenshot());
        files.push(file);
        return;
      }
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
    },
    async stop() {},
    async finish() {
      return { kind, files, ...(kind === 'pages' ? { refused } : {}) };
    },
  };
}

// capture returns { begin(place), end(place), stop(), finish() } for page. begin runs before
// the actions of step place + 1, end after them, and stop ends a film that did not finish.
// spec is { kind: 'film' | 'pictures' | 'pages', dir, name, widths, imagesMs, pictures,
// highlight }: name is the scenario of a film or of pictures, widths the widths of pages,
// imagesMs the most time for the images of one picture of a page, pictures true for a film
// that also takes the pictures, and highlight the colour of the click rings of a film.
function capture(page, spec) {
  return spec.kind === 'film' ? startFilm(page, spec.dir, spec)
    : startPictures(page, spec.dir, spec);
}

// The codes of a write that failed for the disk of the machine, not for the page or the script.
const DISK_CODES = ['ENOSPC', 'EIO', 'EDQUOT', 'EROFS', 'EFBIG'];

// diskFault returns the first line of the message of error when a file could not be written
// because of the disk, such as one that is full, and null for any other error, such as a page
// that is closed. A message that does not start with the code gets the code in front.
function diskFault(error) {
  if (!error || !DISK_CODES.includes(error.code)) return null;
  const line = String(error.message || error).split('\n')[0];
  return line.startsWith(error.code) ? line : `${error.code}: ${line}`;
}

module.exports = {
  HOLD_MS, MOST_PAGES, PAGE_WIDTHS, PAGES_FILE, SCREENSHOT_MOST_BYTES, SCREENSHOT_MOST_FILES,
  capture,
  diskFault,
};
