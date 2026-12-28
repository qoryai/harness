// The time of one call of the verb film, in ms. The call ends within CALL_MS: the runner gets
// what is left of it after the stop of the runner and the encode, and the waits of a demo
// script, in its setup and its steps, get what is left of the runner's time after START_MS.
// lib/demo-script.cjs refuses a script whose waits add up to more than WAITS_MS, so that each
// script that passes can be filmed. The time in which the app loads comes on top of the start
// and the waits, so a film of a slow app can still reach the limit. Run the film call with a
// tool timeout of at least 600 s.
'use strict';

// The limit of a tool call, and the reserve below it. The ffmpeg floor of 5 s is not used
// after a run within its limit. Of the 15 s, the delete of 28,000 frames takes 1.7 s and the
// start of Node 0.1 s (measured on this development machine, with 28,000 jpeg files of 50 KB),
// so about 13 s are left.
const TOOL_CALL_MS = 600000;
const MARGIN_MS = 15000;
// shortcut: a runtime whose tool calls cannot last 600 s cannot run a film call; give it a
// call in the background when one exists.
const CALL_MS = TOOL_CALL_MS - MARGIN_MS;
// The time that lib/preflight.cjs adds to the limit of the runner to stop it.
const STOP_MS = 15000;
// The time of the encode of verbs/film.cjs in a call. Measured with ffmpeg 7.1.5 in a
// debian:trixie-slim container on an unloaded machine, for 28,000 frames of 50 KB: 29 s with 18
// CPUs and 61 s with 2 CPUs. film steps runs in no tool call, and gives each encode CALL_MS.
// shortcut: the image of the run was not available to measure, so ENCODE_MS holds for 18 CPUs
// and not for 2; replace it with the measurement of the run image when it exists.
const ENCODE_MS = 35000;
// The most time of the runner of a film.
const RUN_BUDGET_MS = CALL_MS - STOP_MS - ENCODE_MS;
// The time of the app's start, in which the start of the browser and the sign-in count too,
// but not the time in which the app loads a page of the sign-in. One deadline of the runner,
// START_MS after its start, stops them when they pass it.
const START_MS = 120000;
// The time of the waits of the setup and the steps of a script.
const WAITS_MS = RUN_BUDGET_MS - START_MS;
// The pages of a film pages call that fit whatever they take. The call begins a page after them
// only when the most time of a page is left, and the next call takes the others.
const SURE_PAGES = 3;
// The time for the images of all pictures of SURE_PAGES pages to load, which the pictures share.
const IMAGES_MS = 54000;
// The most time of a picture besides its images: up to 2 s, SETTLE_MS of lib/browser.cjs for the
// way back and for what moves, and 2 s to take it. With the start, 120 s, three pages that take
// OPEN_MS each, 360 s, IMAGES_MS and those 36 s for 9 pictures take the runner's 570 s.
const PICTURE_MS = 4000;

module.exports = { CALL_MS, ENCODE_MS, IMAGES_MS, MARGIN_MS, PICTURE_MS, RUN_BUDGET_MS, START_MS,
  STOP_MS, SURE_PAGES, TOOL_CALL_MS, WAITS_MS };
