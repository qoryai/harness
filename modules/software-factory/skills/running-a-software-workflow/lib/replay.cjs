// The replay of the actions of a demo script (schemas/demo-script.schema.json) in a Page of
// lib/browser.cjs: open, click, type, press, wait, resize, reopen and scroll. The preflight
// replays the setup of the demo scripts with signIn; a script that films a demo can replay
// its setup and steps with replay.
'use strict';

const { LOAD_MS, originOf } = require('./browser.cjs');

// The time that click and type wait for their target, and wait for its text when the action
// sets no timeout_ms.
const ACTION_MS = 5000;
// The codes of a write that failed for the disk of the machine, not for the page or the script.
const DISK_CODES = ['ENOSPC', 'EIO', 'EDQUOT', 'EROFS', 'EFBIG'];
// The time after the last action of a sign-in for the fields of the variables to go.
const SIGNED_IN_MS = 10000;

// within returns true when url, opened from address, the App address, is a page under it: of
// the same origin, with no user name or password, and with a path that is the path of address
// or below it at a segment boundary. A backslash is refused: a browser reads it as a slash.
function within(url, address) {
  if (url.includes('\\')) return false;
  try {
    const page = new URL(url, address);
    const base = new URL(address);
    const prefix = base.pathname.replace(/\/+$/, '');
    return page.origin === base.origin && !page.username && !page.password &&
      (page.pathname === prefix || page.pathname.startsWith(`${prefix}/`));
  } catch {
    return false;
  }
}

// describe returns the words of an action for a reason, with no value that the action types:
// "action 3 (type into #password)".
function describe(action, place) {
  const what = {
    open: () => `open ${action.url}`,
    click: () => `click ${action.target}`,
    type: () => `type into ${action.target}`,
    press: () => `press ${action.key}`,
    wait: () => 'wait for a text',
    resize: () => `resize to ${action.width} px`,
    reopen: () => 'reopen the browser',
    scroll: () => `scroll to ${action.target}`,
  }[action.do];
  return `action ${place + 1} (${what ? what() : action.do})`;
}

// leftOf returns the time in ms from now to until, a time in ms of Date.now that moves on by
// the time in which the app had not answered page.
const leftOf = (page, until) => (until === undefined ? Infinity
  : until + (page.loading ? page.loading() : 0) - Date.now());

// replay runs actions in order in page. base is the address that a relative url of open is
// read against, and env has the value of each variable of a type action. With origin set,
// the page gets that origin with page.guard of lib/browser.cjs before the first action, an
// open of an address of another origin fails before the page opens it, and an action fails
// once the page has failed a load of another origin, as page.outside shows. It returns
// { done, failure }: done counts the actions that passed, and failure is null, or
// { place, action, why, words, outside, variable } for the first action that failed, where
// outside is the other origin, or null, and variable is the name of a variable that has no value
// in env, or null. A why contains no value of a variable.
// An open waits openMs at most for its page to answer and load. With page.before, which a film
// sets, a click, a scroll and an open after the first action call it with their number just
// before they act: a click and a scroll once their target shows, a click also once the page is
// quiet, and before the page scrolls. A picture of page.before that the disk does not take is no
// fault of the action, so replay throws its error.
async function replay(page, actions, { base, env = {}, actionMs = ACTION_MS, openMs = LOAD_MS,
  origin, until } = {}) {
  if (origin && page.guard) await page.guard(origin);
  for (const [place, action] of actions.entries()) {
    // With until, each action but an open waits at most what is left of it.
    const remaining = leftOf(page, until);
    const limit = (ms) => Math.max(Math.min(ms, remaining), 1);
    const fail = (why, outside = null, variable = null) => ({ done: place, failure: { place,
      action, why, words: `${describe(action, place)} failed: ${why}`, outside, variable } });
    // A new window gets the origin of its first request once it closes, so left waits for
    // the new windows of the page first.
    const left = async () => {
      if (page.settled) await page.settled();
      return fail(`the page opened ${page.outside}, outside the app`, page.outside);
    };
    if (origin && page.outside) return left();
    if (remaining <= 0) {
      return fail('the time for the start of the app, the browser and the sign-in ran out');
    }
    try {
      // A page that was not quiet in the time of the action gets no second wait for it.
      let quiet = true;
      if (page.before && place > 0 && ['click', 'scroll', 'open'].includes(action.do)) {
        if (action.do !== 'open') await page.locate(action.target, limit(actionMs), true);
        if (action.do === 'click') quiet = await page.quiet(limit(actionMs));
        await page.before(place + 1);
      }
      if (action.do === 'open') {
        const url = new URL(action.url, base);
        if (origin && url.origin !== origin) {
          return fail(`the address is outside the app, whose origin is ${origin}`,
            originOf(url.href));
        }
        if (origin && !within(action.url, base)) {
          return fail(`the address is outside the App address ${base}`);
        }
        await page.goto(url.href, openMs);
      } else if (action.do === 'click') {
        await page.click(action.target, limit(actionMs), quiet);
      } else if (action.do === 'type') {
        const value = action.variable === undefined ? action.text : env[action.variable];
        if (typeof value !== 'string' || (action.variable !== undefined && !value)) {
          return fail(`the variable ${action.variable} has no value`, null, action.variable);
        }
        await page.type(action.target, value, limit(actionMs));
      } else if (action.do === 'press') {
        await page.press(action.key);
      } else if (action.do === 'wait') {
        await page.waitText(action.text, limit(action.timeout_ms || actionMs));
      } else if (action.do === 'resize') {
        await page.resize(action.width);
        // The scripts of the page get the new width in the next frame. A page that is loading
        // has it already.
        await page.evaluate('new Promise((done) => requestAnimationFrame(() => done()))',
          limit(actionMs)).catch(() => {});
      } else if (action.do === 'reopen') {
        await page.reopen(limit(actionMs));
      } else if (action.do === 'scroll') {
        await page.locate(action.target, limit(actionMs), false, false, true);
      } else {
        return fail('the action is none of open, click, type, press, wait, resize, reopen and ' +
          'scroll');
      }
    } catch (error) {
      if (error && DISK_CODES.includes(error.code)) throw error;
      if (origin && page.outside) return left();
      return fail(String((error && error.message) || error).split('\n')[0]);
    }
  }
  return { done: actions.length, failure: null };
}

// variablesOf returns the names of the variables that actions type, each once, in order.
function variablesOf(actions) {
  return [...new Set(actions.filter((one) => one.do === 'type' && one.variable !== undefined)
    .map((one) => one.variable))];
}

// signIn replays the actions of a setup in page, a Page with the origin of base, the address
// of the app, and returns { ok, why, outside }, and variable, the name of a variable with no
// value in env, when that fails it. A load of a document of another origin, by
// an open, a redirect, a link or a script, fails the sign-in, outside is that origin, and the
// replay stops there, so no later action types a value of a variable into that page. A new
// window fails the sign-in too, once the Page of a Browser with an origin has closed it. The
// sign-in passes when each action passes and, unless the last action is a wait, which
// already shows the page after the sign-in, each field that a variable was typed into is
// gone from the page within signedInMs: a sign-in that fails shows its form again.
async function signIn(page, actions, { base, env, actionMs = ACTION_MS, openMs = LOAD_MS,
  signedInMs = SIGNED_IN_MS, until } = {}) {
  const origin = new URL(base).origin;
  const done = await replay(page, actions, { base, env, actionMs, openMs, origin, until });
  if (done.failure) {
    return { ok: false, why: done.failure.words, outside: done.failure.outside,
      ...(done.failure.variable ? { variable: done.failure.variable } : {}) };
  }
  const last = actions[actions.length - 1];
  const gone = !last || last.do === 'wait' || await page.poll(async () => {
    for (const target of new Set(actions.filter((one) => one.do === 'type' &&
      one.variable !== undefined).map((one) => one.target))) {
      if (await page.visible(target)) return null;
    }
    return true;
  }, Math.max(Math.min(signedInMs, leftOf(page, until)), 1));
  if (page.settled) await page.settled();
  if (page.outside) {
    return { ok: false, why: `the page opened ${page.outside}, outside the app, after the ` +
      'last action', outside: page.outside };
  }
  if (gone) return { ok: true, why: null, outside: null };
  return { ok: false, why: `the page still showed a field that a variable was typed into ` +
    `${signedInMs / 1000} s after the last action`, outside: null };
}

// signInSetups returns the setups of scripts, the demo scripts, that type a variable: each
// setup once, with its scenarios and the names of its variables, in the order of scripts. A
// setup that types no variable is no sign-in.
function signInSetups(scripts) {
  const setups = new Map();
  for (const script of scripts) {
    const names = variablesOf(script.setup || []);
    if (!names.length) continue;
    const key = JSON.stringify(script.setup);
    if (!setups.has(key)) setups.set(key, { actions: script.setup, names, scenarios: [] });
    setups.get(key).scenarios.push(script.scenario);
  }
  return [...setups.values()];
}

module.exports = {
  ACTION_MS, DISK_CODES, SIGNED_IN_MS, describe, replay, signIn, signInSetups, variablesOf, within,
};
