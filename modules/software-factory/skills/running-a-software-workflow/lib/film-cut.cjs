// The cut of a film: the capture of lib/capture.cjs without the time in which the player only
// waited for the app, and with the result of each step held longer. verbs/film.cjs encodes the
// result. The frames for the reviewer come from the capture before the cut.
'use strict';

const { HOLD_MS } = require('./capture.cjs');

// The time that the last picture of a step stays, of which the capture has HOLD_MS.
const RESULT_MS = 3000;
const LONGER_MS = RESULT_MS - HOLD_MS;
// What stays of a wait whose picture is not blank: a loading state can be what a criterion asks
// for.
const KEPT_MS = 1000;

// shownIn returns the parts { from, to, blank } of the wait { from, to } in order, each with the
// pictures of frames in it that are all blank, or all not.
function shownIn(frames, { from, to }, blank) {
  const parts = [];
  frames.forEach((frame, at) => {
    const start = Math.max(frame.at, from);
    const end = Math.min(at + 1 < frames.length ? frames[at + 1].at : Infinity, to);
    if (start >= end) return;
    const last = parts.at(-1);
    if (last && last.blank === blank.has(frame.file)) last.to = end;
    else parts.push({ from: start, to: end, blank: blank.has(frame.file) });
  });
  return parts;
}

// cut returns capture without waits, and with frames, starts, before and end moved to their
// times in the film.
// Each wait of waits goes, except the first KEPT_MS of each part of it with a picture. blank
// is the set of the files of the frames whose picture is blank. failed is the number of the
// step that failed, or null: nothing goes from its start on, as the wait can be the failure.
function cut(capture, { blank = new Set(), failed = null } = {}) {
  const { waits = [], ...rest } = capture;
  const { frames, starts, before = [], end } = rest;
  const until = failed === null ? end : starts[failed - 1];
  const gone = waits.map(({ from, to }) => ({ from, to: Math.min(to, until) }))
    .flatMap((wait) => shownIn(frames, wait, blank))
    .map((part) => ({ from: part.blank ? part.from : part.from + KEPT_MS, to: part.to }))
    .filter(({ from, to }) => from < to);
  const moved = (time) => time -
    gone.reduce((sum, { from, to }) => sum + Math.max(Math.min(time, to) - from, 0), 0) +
    LONGER_MS * starts.filter((start, at) => at > 0 && start <= time).length;
  const placed = frames.map((frame) => ({ ...frame, at: moved(frame.at) }));
  return { ...rest,
    // The frames of a part that is gone all get its place, where the last of them shows.
    frames: placed.filter(({ at }, place) => place + 1 === placed.length ||
      placed[place + 1].at > at),
    starts: starts.map(moved), before: before.map((one) => ({ ...one, at: moved(one.at) })),
    end: moved(end) + LONGER_MS };
}

module.exports = { KEPT_MS, RESULT_MS, cut };
