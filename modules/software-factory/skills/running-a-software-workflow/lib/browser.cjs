// A headless browser that runs the pages of an app, driven through the Chrome DevTools
// protocol on a pipe (--remote-debugging-pipe), with no npm package. The preflight replays the
// sign-in of the demo scripts with it, and a script that films a demo can use it too.
//
// Unlike the browser of render-mockups.cjs, a page here runs its scripts and reaches the
// network, because an app needs both to sign in. A Browser with an origin reaches only that
// origin's host and port: it sends every other request, of any kind, to a proxy at a port
// where nothing listens, so the request fails. A page of a Page with an origin opens no new
// window: the browser closes each one before its first request.
'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// The browser of qory's agent image first, then the names that a dev container or the computer of
// a member may have on PATH, then the places of macOS, which puts no browser on PATH.
const BROWSERS = ['/usr/bin/chromium', 'chromium', 'chromium-browser', 'google-chrome',
  'google-chrome-stable', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium'];

// The size in px of the window of each page, the same in a demo run as in the film.
const WIDTH = 1280;
const HEIGHT = 720;

// --use-mock-keychain and --password-store=basic, because Chrome on macOS otherwise opens the
// keychain and can show a dialog to the person at the screen.
const FLAGS = ['--headless=new', '--remote-debugging-pipe', '--no-first-run',
  '--no-default-browser-check', '--use-mock-keychain', '--password-store=basic',
  `--window-size=${WIDTH},${HEIGHT}`];

// sandboxFlags returns --no-sandbox inside the wall of a run and for root, where Chrome does not
// start without it. On the computer of a person, the sandbox of the browser stays on.
function sandboxFlags(walled = fs.existsSync('/qory/qory'),
  root = Boolean(process.getuid) && process.getuid() === 0) {
  return walled || root ? ['--no-sandbox'] : [];
}

const STOP_MS = 2000;
// The time that halt waits for the browser to exit, and the wait before the second removal
// of its folder.
const HALT_MS = 1000;
const RETRY_MS = 500;
const POLL_MS = 100;
// Two waits of the player with less than SAME_WAIT_MS and no action between them are one wait,
// such as the search for a target and the wait for a quiet page after it. An open, a wait and a
// scroll that found what they name end their wait, so the next one is another. Two times in which
// the clock stood with at most SAME_LOAD_MS between them are one, as a page that loads modules
// asks for the next one only once it ran the last.
const SAME_WAIT_MS = 20;
const SAME_LOAD_MS = 100;
// The most time for a page of film pages to open: its server answers, and the page loads. A
// dev server that builds a page on its first request takes a minute and more to answer it.
const OPEN_MS = 120000;
// The most time that one action of a replay gives the app to answer: an open for its page, and
// each other action while its clock stands (clock of Page). The first page of a dev server
// took 105 s in a run.
const LOAD_MS = 240000;
// The types of the requests that stop the clock. The page needs the whole of a document, a
// script and a stylesheet, so those count to their end. A fetch can stay open as a stream, so
// it counts to its first answer.
const WHOLE = ['Document', 'Script', 'Stylesheet'];
const LOADING = [...WHOLE, 'Fetch', 'XHR'];
// The characters that a shell reads in double quotes, where the reason of a failed action goes
// as the cause of a verdict.
const SHELL = /["`$\\]/g;
// The time with no open request after which a page counts as loaded: a script that has just
// loaded sets up the page, or asks for the next one, right after.
const QUIET_MS = 500;
// The most time that a fetch keeps a page from counting as loaded, so that a call that never
// gets an answer does not cost LOAD_MS before a click.
const CALL_MS = 60000;
// The most time that showImages stays at each part of the page: a script that loads an image
// when it comes near the window may look only a few times a second. And the most time for the
// images to be decoded and for the transitions that end to end.
const LINGER_MS = 150;
const SETTLE_MS = 1000;
// How many times its first height a page may reach while showImages scrolls it.
const GROWTH = 4;
// The most time for the browser to start, and for the browser to return the result of one
// call of the protocol.
const START_MS = 15000;
const SEND_MS = 10000;
// The proxy of a Browser with an origin: port 9, the discard port, where nothing listens in
// a dev container, so each request through it fails.
const DEAD_PROXY = 'http://127.0.0.1:9';
// The most time to wait for the first request of a new window, whose origin is the outside.
const POPUP_MS = 2000;
// The outside of a page whose new window has no request yet, or one to the app's origin.
const NEW_WINDOW = 'a new window';

// The colour of the click ring of a film when the run gives none or one that HIGHLIGHT_TEXT
// refuses: the light --q-ring of Qory Apiary (apiary assets/css/app.css:124).
const HIGHLIGHT = 'oklch(62% 0.15 70)';
// A highlight is one CSS colour of 1 to 64 characters, as the run's inputs bound it. It lands
// in the shell command of the step film and in the page that a film records, so it may have
// only these characters: no quote, semicolon, brace, colon or backslash. It may not start with
// -, which film steps would read as a flag.
const HIGHLIGHT_TEXT = /^(?!-)[A-Za-z0-9 #%.,()/-]{1,64}$/;

// highlightOf returns value when HIGHLIGHT_TEXT takes it, else fallback.
const highlightOf = (value, fallback = HIGHLIGHT) =>
  (typeof value === 'string' && HIGHLIGHT_TEXT.test(value) ? value : fallback);

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// limited resolves as promise does, or rejects with an Error of why after ms.
function limited(promise, ms, why) {
  let timer;
  const late = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(why)), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

// originOf returns the origin of url, such as https://login.example.com, or its scheme, such
// as data:, for an address with no origin. It returns null for no address.
function originOf(url) {
  try {
    const parsed = new URL(url);
    return parsed.origin === 'null' ? parsed.protocol : parsed.origin;
  } catch {
    return null;
  }
}

// proxyFlags returns the flags that send each request to DEAD_PROXY, except one to the host
// and port of origin. <-loopback> removes the rule that sends no request to localhost and
// 127.0.0.1 through a proxy. In tests on Chrome 157 and Chromium 153, WebRTC then sends no
// UDP packet, since it may use only the proxy. The lookup of each host name fails, except of
// 127.0.0.1 and the host of origin. In the tests, a TURN server over TCP and a WebTransport
// or HTTP/3 server on 127.0.0.1 get no connection and no packet. With only
// `--force-webrtc-ip-handling-policy`, Chrome 157 and Chromium 153 sent STUN packets.
function proxyFlags(origin) {
  const url = new URL(origin);
  const port = url.port || { 'http:': '80', 'https:': '443' }[url.protocol];
  const hosts = [...new Set(['127.0.0.1', url.hostname.replace(/^\[(.*)\]$/, '$1')])];
  return [`--proxy-server=${DEAD_PROXY}`,
    `--proxy-bypass-list=<-loopback>;${url.hostname}:${port}`,
    '--webrtc-ip-handling-policy=disable_non_proxied_udp',
    `--host-resolver-rules=MAP * ~NOTFOUND, ${hosts.map((one) => `EXCLUDE ${one}`).join(', ')}`];
}

// executable reports whether file is a regular file that the user may run.
function executable(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

// findBrowser returns the path of the first of candidates that exists and runs: an absolute
// path as it is, a name in a folder of the PATH of env. It returns null for none.
function findBrowser(env = process.env, candidates = BROWSERS) {
  const folders = String((env && env.PATH) || '').split(path.delimiter).filter(Boolean);
  for (const one of candidates) {
    if (path.isAbsolute(one)) {
      if (executable(one)) return one;
      continue;
    }
    const found = folders.map((folder) => path.join(folder, one)).find(executable);
    if (found) return found;
  }
  return null;
}

// A headless browser. With origin, it reaches no other host and port than origin's, as
// proxyFlags sets, and pauses each new target before it runs, so that a Page with an origin
// closes each new window of its page before the window sends a request.
class Browser {
  constructor(bin, { origin } = {}) {
    this.bin = bin;
    this.origin = origin || null;
    this.nextId = 0;
    this.pending = new Map();
    this.handlers = new Set();
    // The Page of each browser context, by its id.
    this.pages = new Map();
    this.output = '';
  }

  // start starts the browser with a new profile in a new temporary folder, and resolves once
  // the browser returns its version on the pipe, or rejects after ms.
  async start(ms = START_MS) {
    const version = await this.launch(ms);
    if (this.origin) {
      await this.send('Target.setAutoAttach',
        { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    }
    return version;
  }

  launch(ms) {
    this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qory-browser-'));
    const env = {
      PATH: process.env.PATH || '/usr/bin:/bin',
      HOME: process.env.HOME || this.dir,
      XDG_CONFIG_HOME: path.join(this.dir, 'config'),
      XDG_CACHE_HOME: path.join(this.dir, 'cache'),
    };
    const args = [...FLAGS, ...sandboxFlags(), ...(this.origin ? proxyFlags(this.origin) : []),
      `--user-data-dir=${path.join(this.dir, 'profile')}`, 'about:blank'];
    // detached makes the browser the leader of a new process group, so that killGroup stops
    // each child of the browser with it.
    this.proc = spawn(this.bin, args,
      { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'], env, detached: true });
    this.pid = this.proc.pid;
    // A process that exits before halt, as by process.exit, kills the process group of the
    // browser and removes its temporary folder, also when the browser exited first and a child
    // of the browser still runs. halt removes this handler.
    this.onExit = () => {
      this.killGroup();
      try {
        fs.rmSync(this.dir, { recursive: true, force: true });
      } catch {
        // A child of the browser can still write here.
      }
    };
    process.once('exit', this.onExit);
    this.proc.stdout.on('data', (data) => { this.output = (this.output + data).slice(-4000); });
    this.proc.stderr.on('data', (data) => { this.output = (this.output + data).slice(-4000); });
    this.exited = new Promise((resolve) => {
      this.proc.on('error', (error) => resolve({ error: error.message }));
      this.proc.on('exit', (code, signal) => resolve({ code, signal }));
    });
    let buffer = Buffer.alloc(0);
    this.proc.stdio[4].on('data', (data) => {
      buffer = Buffer.concat([buffer, data]);
      let end = buffer.indexOf(0);
      while (end >= 0 && !this.broken) {
        let message;
        try {
          message = JSON.parse(buffer.subarray(0, end).toString());
        } catch {
          this.fail('the browser wrote a message that is no JSON');
          return;
        }
        this.receive(message);
        buffer = buffer.subarray(end + 1);
        end = buffer.indexOf(0);
      }
    });
    this.proc.stdio[3].on('error', () => {});
    this.proc.stdio[4].on('error', () => {});
    return limited(Promise.race([
      this.send('Browser.getVersion', {}, undefined, ms + 1000),
      this.exited.then((how) => {
        throw new Error(`the browser exited before it started: ${JSON.stringify(how)}`);
      }),
    ]), ms, `the browser did not start within ${ms / 1000} s`);
  }

  // killGroup sends SIGKILL to the process group of the browser, whose id is the pid that
  // spawn returned: spawn with detached made that group for the browser alone.
  killGroup() {
    if (!Number.isInteger(this.pid) || this.pid <= 1) return;
    try {
      process.kill(-this.pid, 'SIGKILL');
    } catch {
      // The group has no process left.
    }
  }

  // fail rejects each call that waits for its result with why, and each later call too.
  fail(why) {
    this.broken = why;
    for (const waiting of this.pending.values()) {
      clearTimeout(waiting.timer);
      waiting.reject(new Error(`${waiting.method}: ${why}`));
    }
    this.pending.clear();
  }

  receive(message) {
    if (this.stopped) return;
    if (message.method === 'Target.attachedToTarget' && !message.sessionId) {
      this.attached(message.params);
      return;
    }
    const waiting = message.id && this.pending.get(message.id);
    if (!waiting) {
      for (const handler of this.handlers) handler(message);
      return;
    }
    this.pending.delete(message.id);
    clearTimeout(waiting.timer);
    if (message.error) waiting.reject(new Error(`${waiting.method}: ${message.error.message}`));
    else waiting.resolve(message.result);
  }

  // attached handles a target that the browser paused at its start: a new window of a Page
  // with an origin goes to that Page, which closes it. Each other paused target, such as the
  // tab of a new Page or a service worker, runs on, and the browser detaches from it. A
  // target that is not paused, such as the tab that page attaches to, stays as it is.
  attached({ sessionId, targetInfo, waitingForDebugger }) {
    const page = this.pages.get(targetInfo.browserContextId);
    if (waitingForDebugger && targetInfo.type === 'page' && page && page.origin &&
      targetInfo.targetId !== page.targetId) {
      page.popup(sessionId, targetInfo);
      return;
    }
    if (!waitingForDebugger) return;
    this.send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {})
      .finally(() => this.send('Target.detachFromTarget', { sessionId }).catch(() => {}));
  }

  // send calls method of the protocol, and resolves to its result, or rejects when the
  // browser returns no result within ms.
  send(method, params = {}, sessionId, ms = SEND_MS) {
    if (this.stopped) return Promise.reject(new Error(`${method}: the browser stopped`));
    if (this.broken) return Promise.reject(new Error(`${method}: ${this.broken}`));
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(Object.assign(new Error(`${method}: the browser returned no result within ` +
          `${ms / 1000} s`), { timedOut: true }));
      }, ms);
      this.pending.set(id, { resolve, reject, method, timer });
      const message = { id, method, params };
      if (sessionId) message.sessionId = sessionId;
      this.proc.stdio[3].write(`${JSON.stringify(message)}\0`);
    });
  }

  // page returns a new Page in a new browser context, which shares no cookie or storage with
  // another page, whose window is WIDTH x HEIGHT px. With origin, the page
  // loads no document of another origin in any of its frames, as Page states. An origin other
  // than that of the Browser throws.
  async page({ origin } = {}) {
    if (origin && this.origin !== origin) {
      throw new Error(`the browser blocks no request outside ${origin}: start it with ` +
        'new Browser(bin, { origin })');
    }
    const { browserContextId } = await this.send('Target.createBrowserContext');
    const { targetId } = await this.send('Target.createTarget',
      { url: 'about:blank', browserContextId });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(this, { browserContextId, targetId, sessionId });
    this.pages.set(browserContextId, page);
    if (origin) await page.guard(origin);
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Network.enable');
    await page.resize(WIDTH);
    return page;
  }

  // stop kills the process group of the browser, waits up to STOP_MS for the browser to exit,
  // and removes its temporary folder.
  stop() {
    return this.halt(STOP_MS);
  }

  // halt kills the process group of the browser, waits up to ms for the browser to exit, so
  // that it no longer writes to its profile, and removes its temporary folder, for a process
  // that exits right after. The kill stops each child of the browser that stayed in its group:
  // the tests show it for a child that ignores SIGHUP and SIGTERM and keeps stdout, stderr and
  // the pipes open, after which the process exits within 5 s. halt also closes the pipes of
  // the browser; no test covers a child that left the group.
  async halt(ms = HALT_MS) {
    this.stopped = true;
    for (const waiting of this.pending.values()) {
      clearTimeout(waiting.timer);
      waiting.reject(new Error(`${waiting.method}: the browser stopped`));
    }
    this.pending.clear();
    if (this.proc) {
      this.killGroup();
      process.removeListener('exit', this.onExit);
      let timer;
      await Promise.race([this.exited,
        new Promise((resolve) => { timer = setTimeout(resolve, ms); })]);
      clearTimeout(timer);
      for (const stream of this.proc.stdio) {
        if (stream) stream.destroy();
      }
      this.proc.unref();
    }
    await this.removeDir();
  }

  // removeDir removes the temporary folder, and once more after RETRY_MS when a child of the
  // browser still wrote to it.
  async removeDir() {
    if (!this.dir) return;
    for (const wait of [0, RETRY_MS]) {
      if (wait) await sleep(wait);
      try {
        fs.rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch {
        // A child of the browser can still write here: the next round removes it.
      }
      if (!fs.existsSync(this.dir)) return;
    }
  }
}

// The keys that press takes by name, each with its code and key code. A letter or digit
// takes neither from here.
const KEYS = {
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  Tab: { code: 'Tab', keyCode: 9 },
  Escape: { code: 'Escape', keyCode: 27 },
  Backspace: { code: 'Backspace', keyCode: 8 },
  Delete: { code: 'Delete', keyCode: 46 },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  Home: { code: 'Home', keyCode: 36 },
  End: { code: 'End', keyCode: 35 },
  PageUp: { code: 'PageUp', keyCode: 33 },
  PageDown: { code: 'PageDown', keyCode: 34 },
};
// The bits of each modifier in Input.dispatchKeyEvent.
const MODIFIERS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };

// keyOf returns { key, code, keyCode, text, modifiers } of a key such as Enter, a or
// Control+A, or null for a key that press does not take.
function keyOf(given) {
  const parts = String(given).split('+');
  const name = parts.pop();
  let modifiers = 0;
  for (const part of parts) {
    if (!Object.hasOwn(MODIFIERS, part)) return null;
    modifiers |= MODIFIERS[part];
  }
  if (Object.hasOwn(KEYS, name)) {
    const one = KEYS[name];
    return { key: one.key || name, code: one.code, keyCode: one.keyCode,
      text: modifiers & ~MODIFIERS.Shift ? undefined : one.text, modifiers };
  }
  if (!/^[A-Za-z0-9]$/.test(name)) return null;
  const upper = name.toUpperCase();
  const digit = /[0-9]/.test(name);
  return { key: name, code: digit ? `Digit${name}` : `Key${upper}`, keyCode: upper.charCodeAt(0),
    text: modifiers & ~MODIFIERS.Shift ? undefined : name, modifiers };
}

// The script that finds the element of a target in a page: text=<words> is the innermost
// visible element whose text contains the words, in any case and with runs of white space as
// one space; any other target is a CSS selector, and the first visible element that it
// matches. It keeps the element for FOCUSED, and returns the centre of its box, null for no
// element, or { error } for a selector that the page cannot read. Unless only is true, it
// first scrolls the element into view, and returns { why } when the centre is not the same in
// two frames in a row, or is outside the window. An element that only an animation with no end
// moves never stands still, so it needs no two equal frames. When the page replaces the
// element meanwhile, as a list that renders on scroll does, it finds the target again. With
// click true, it returns the point nearest the centre where a click reaches the element, or
// { covered, label } with the tag and the text of what is over it. A click reaches the element
// also on the link, button or label that it is in, on the control of that label, and, for an
// element in none of these, on a control over it in the same positioned box, such as the link
// that covers a card. It reaches a field also on what the widget of the field draws over it,
// which is in no control and in a box of about the size of the field. With stay true, it
// returns { moved } when the page undid the scroll within the two frames: the element is not where
// the scroll put it, and the vertical scroll position of the page or of a box around it is not
// the one that the scroll set. It also does when the element went more than a quarter of the
// window away, or out of a window that had it whole. Any other move is none, as of an animation
// or of a carousel, which scrolls sideways.
const LOCATE = `async (target, only, click, stay) => {
  const visible = (el) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' &&
      style.display !== 'none';
  };
  const find = () => {
    if (target.startsWith('text=')) {
      const words = target.slice(5).replace(/\\s+/g, ' ').trim().toLowerCase();
      const all = new Set([...document.querySelectorAll('body *')].filter((one) => visible(one) &&
        (one.innerText || '').replace(/\\s+/g, ' ').toLowerCase().includes(words)));
      return [...all].find((one) => ![...one.children].some((child) => all.has(child))) || null;
    }
    try {
      return [...document.querySelectorAll(target)].find(visible) || null;
    } catch (error) {
      return { error: 'the target is no CSS selector and does not start with text=' };
    }
  };
  let el = find();
  if (!el || el.error) return el;
  const centre = () => {
    if (!el.isConnected) el = find() || el;
    window[Symbol.for('qory.located')] = el;
    const box = el.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  };
  if (only) return centre();
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  // The vertical scroll positions of the page and of each box around the element.
  const tops = () => {
    const all = [];
    for (let one = el.parentElement; one; one = one.parentElement) all.push(one.scrollTop);
    return all.join();
  };
  const put = { ...centre(), tops: tops() };
  const frame = () => new Promise((done) => requestAnimationFrame(() => done(centre())));
  const first = await frame();
  const at = await frame();
  if (!visible(el)) return { why: 'did not stand still' };
  if (first.x !== at.x || first.y !== at.y) {
    const ends = document.getAnimations().filter((one) => one.playState === 'running' &&
      one.effect && !one.effect.pseudoElement && one.effect.target &&
      one.effect.target.contains(el)).map((one) => one.effect.getComputedTiming().endTime);
    if (!ends.length || !ends.every((end) => end === Infinity)) {
      return { why: 'did not stand still' };
    }
  }
  const shown = ({ x, y }) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight;
  if (stay) {
    const { width, height } = el.getBoundingClientRect();
    const whole = ({ x, y }) => x >= width / 2 && y >= height / 2 &&
      x + width / 2 <= innerWidth && y + height / 2 <= innerHeight;
    if ((Math.abs(at.y - put.y) > 1 && tops() !== put.tops) ||
      Math.abs(at.x - put.x) > innerWidth / 4 || Math.abs(at.y - put.y) > innerHeight / 4 ||
      (whole(put) && !whole(at))) return { moved: true };
  }
  if (!shown(at)) return { why: 'did not come into the window' };
  if (!click) return at;
  const control = 'a[href], button, input, select, textarea, summary, [role=button], ' +
    '[role=link], [onclick], [tabindex]:not([tabindex^="-"])';
  const own = el.closest(control) || el;
  const label = el.closest('label');
  const parts = [own, ...(own.labels || []), label, label && label.control].filter(Boolean);
  const box = el.getBoundingClientRect();
  const shares = [0.5, 0.3, 0.7, 0.1, 0.9];
  const spots = shares.flatMap((down) => shares.map((right) => (
    { x: box.left + box.width * right, y: box.top + box.height * down }))).filter(shown)
    .map((spot) => ({ ...spot, hit: document.elementFromPoint(spot.x, spot.y) }))
    .filter((spot) => spot.hit);
  const takes = getComputedStyle(el).pointerEvents !== 'none' && !el.closest('[inert]');
  const free = spots.find(({ hit }) => parts.some((one) => one.contains(hit))) ||
    (takes && spots.find(({ hit }) => hit.contains(el))) ||
    (own === el && !el.matches(control) && spots.find(({ hit }) => {
      const over = hit.closest(control);
      const card = over && over.offsetParent;
      return card && card !== document.body && card.contains(el);
    }));
  const near = !free && takes && el.matches('input, select, textarea') && spots.find(({ hit }) => {
    if (hit.closest(control)) return false;
    let both = el;
    while (both && !both.contains(hit)) both = both.parentElement;
    const wide = both && both.getBoundingClientRect();
    return wide && wide.width <= box.width + 48 && wide.height <= box.height + 48;
  });
  if (free || near) return { x: (free || near).x, y: (free || near).y };
  const { hit } = spots[0] || {};
  if (!hit || hit.contains(el)) return { why: 'took no click' };
  const field = hit.isContentEditable || hit.matches('input, select, textarea');
  return { covered: hit.tagName.toLowerCase(),
    label: hit.getAttribute('aria-label') || (field ? '' : hit.innerText) || '' };
}`;

// The script that returns the origin of the page, whether the focus is in a frame, and
// whether it is in the element that LOCATE found last, in this document.
const FOCUSED = `(() => {
  const el = window[Symbol.for('qory.located')];
  const active = document.activeElement;
  const frame = Boolean(active && active.tagName === 'IFRAME');
  return { origin: location.origin, frame,
    focused: Boolean(el && active && !frame && (active === el || el.contains(active))) };
})()`;

// The size in px of the click ring at its widest, and the time in ms that it spreads and fades.
const RING_PX = 56;
const RING_MS = 700;
// The time in ms that a click of a film waits after its ring starts, so that the ring shows
// spread also when the click opens another page, which ends the ring.
const RING_HOLD_MS = 250;

// The script that draws the marks of a film: an arrow cursor with its tip at x, y and, with
// ring, a ring in colour that spreads from there and fades, and resolves RING_HOLD_MS after
// the ring starts. With shown false, it hides the marks, and with shown true it shows them
// again, and draws nothing. The marks are in a closed shadow root of the element qory-marks
// after the body, fixed over the window and hidden from screen readers: they take no click,
// move no element, and no selector of the page reaches inside them. The element is a manual
// popover, shown again at each mark, so it paints above each modal dialog and popover of the
// page, which no z-index does. Each style is set through the CSSOM, which a Content Security
// Policy of the page allows. For a colour that the browser does not read, the ring has
// fallback.
const MARKS = `(x, y, colour, fallback, ring, shown) => {
  const key = Symbol.for('qory.marks');
  const set = (el, styles) => {
    for (const [name, value] of Object.entries(styles)) {
      el.style.setProperty(name, value, 'important');
    }
  };
  let marks = window[key];
  if (typeof shown === 'boolean') {
    if (marks) set(marks.host, { visibility: shown ? 'visible' : 'hidden' });
    return;
  }
  if (!marks || !marks.host.isConnected) {
    const host = document.createElement('qory-marks');
    host.setAttribute('aria-hidden', 'true');
    host.popover = 'manual';
    set(host, { all: 'initial', position: 'fixed', inset: '0', 'pointer-events': 'none',
      'z-index': '2147483647', overflow: 'hidden', visibility: 'visible' });
    const root = host.attachShadow({ mode: 'closed' });
    const svg = 'http://www.w3.org/2000/svg';
    const cursor = document.createElementNS(svg, 'svg');
    for (const [name, value] of [['width', '20'], ['height', '27.5'], ['viewBox', '0 0 16 22']]) {
      cursor.setAttribute(name, value);
    }
    const arrow = document.createElementNS(svg, 'path');
    for (const [name, value] of [['d', 'M1 1 L1 17.5 L5.2 13.6 L8.1 20.2 L11 18.9 L8.2 12.5 ' +
      'L13.9 12.5 Z'], ['fill', '#000'], ['stroke', '#fff'], ['stroke-width', '1.4'],
      ['stroke-linejoin', 'round']]) {
      arrow.setAttribute(name, value);
    }
    cursor.append(arrow);
    set(cursor, { position: 'fixed', display: 'none', overflow: 'visible' });
    root.append(cursor);
    document.documentElement.append(host);
    marks = { host, root, cursor };
    window[key] = marks;
  }
  try {
    if (marks.host.matches(':popover-open')) marks.host.hidePopover();
    marks.host.showPopover();
  } catch {
    // A browser with no popover keeps the marks at the top z-index.
  }
  set(marks.cursor, { display: 'block', left: (x - 1.25) + 'px', top: (y - 1.25) + 'px' });
  if (!ring) return;
  const paint = CSS.supports('color', colour) ? colour : fallback;
  const one = document.createElement('div');
  set(one, { position: 'fixed', left: (x - ${RING_PX / 2}) + 'px', top: (y - ${RING_PX / 2}) + 'px',
    width: '${RING_PX}px', height: '${RING_PX}px', 'box-sizing': 'border-box',
    'border-radius': '50%', border: '3px solid ' + paint });
  one.style.setProperty('box-shadow', '0 0 12px 4px color-mix(in srgb, ' + paint +
    ' 55%, transparent)', 'important');
  marks.root.insertBefore(one, marks.cursor);
  one.animate([{ transform: 'scale(0.35)', opacity: 1 },
    { transform: 'scale(0.9)', opacity: 0.9, offset: 0.45 },
    { transform: 'scale(1.1)', opacity: 0 }], { duration: ${RING_MS}, easing: 'ease-out' })
    .finished.catch(() => {}).then(() => one.remove());
  return new Promise((resolve) => { setTimeout(resolve, ${RING_HOLD_MS}); });
}`;

// One tab of the app, in a new browser context that no other Page shares. It dismisses each
// dialog of the page, such as an alert, which would stop the page until a person closes it.
// With an origin, which page({ origin }) or guard sets, the page fails the load of each
// document of another origin, in the tab and in each frame, such as one that a redirect, a
// link or a script opens, and outside is the origin of the first such load; type and press
// then act only on a page of origin. It also closes each new window of the page, such as one
// that window.open or a form or link with target=_blank opens, before its first request, and
// outside is then the origin of that request, or NEW_WINDOW for one to origin or for none
// within POPUP_MS. Only a Page of a Browser with an origin gets its new windows.
class Page {
  constructor(browser, { browserContextId, targetId, sessionId }) {
    this.browser = browser;
    this.browserContextId = browserContextId;
    this.targetId = targetId;
    this.sessionId = sessionId;
    this.origin = null;
    this.outside = null;
    this.loads = 0;
    // What the page waits for, which track keeps: the open requests of LOADING by their id,
    // with held true for one that stops the clock; the addresses that this document fetched
    // already; the addresses that had no answer in LOAD_MS; the time in ms that the clock
    // stood, and since when it stands, or null; the time of the last change; and LOAD_MS and
    // CALL_MS, which only a test sets lower.
    this.requests = new Map();
    this.asked = new Set();
    this.unanswered = new Set();
    this.stoodMs = 0;
    this.standsSince = null;
    this.changedAt = 0;
    // For waits: the times [from, to] in which the clock stood, those in which the player only
    // waited, in an open, a wait or the search for a target, whether the next of these is a new
    // wait, as the player acted or found what the action names, and the times at which the tab
    // got a new document.
    this.opened = [];
    this.stands = [];
    this.idles = [];
    this.acted = false;
    this.loadMs = LOAD_MS;
    this.callMs = CALL_MS;
    // The addresses of the fetches that kept the page from being quiet for callMs.
    this.hung = new Set();
    // The values of the variables of the run, which no reason of a failed action may show. The
    // runner sets them before the page opens the app.
    this.values = [];
    // The ids of the image requests that have no end yet, after watchImages, or null before.
    this.images = null;
    // The y at which showImages stops its scroll, set by the first call after watchImages.
    this.scrollEnd = null;
    // The colour of the marks of a film, which showMarks sets, or null for no marks; and the
    // place of the last click, where a new document gets the cursor.
    this.marks = null;
    this.pointer = null;
    // Set while reopen opens an empty document of origin in place of the page of the app.
    this.blank = false;
    // The new windows that wait for their first request, each a promise.
    this.popups = new Set();
    this.handler = (message) => {
      if (message.sessionId !== this.sessionId) return;
      if (message.method === 'Page.loadEventFired') {
        this.loads += 1;
        if (this.marks && this.pointer) this.mark(this.pointer, false);
      }
      if (message.method === 'Page.javascriptDialogOpening') {
        this.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
      }
      if (message.method === 'Fetch.requestPaused') this.paused(message.params);
      this.track(message);
      if (!this.images) return;
      if (message.method === 'Network.requestWillBeSent' && message.params.type === 'Image') {
        this.images.add(message.params.requestId);
      }
      if (['Network.loadingFinished', 'Network.loadingFailed'].includes(message.method)) {
        this.images.delete(message.params.requestId);
      }
    };
    browser.handlers.add(this.handler);
  }

  // track keeps the requests that the page waits for. A fetch to a method and path that the
  // document asked for already does not count, or a page that polls would stop the clock for
  // as long as it is open. The script of a worker has no loaderId, and the browser reports no
  // end of it to the page, so it does not count either.
  track({ method, params }) {
    const { requestId: id } = params || {};
    if (method === 'Network.requestWillBeSent') {
      const { type, loaderId, request } = params;
      if (!loaderId || !LOADING.includes(type) || !/^https?:/.test(request.url)) return;
      const address = `${request.method} ${new URL(request.url).pathname}`;
      const whole = WHOLE.includes(type);
      if (!whole && this.asked.has(address)) return;
      if (!whole) this.asked.add(address);
      this.requests.set(id, { since: Date.now(), ...this.requests.get(id), address, loaderId,
        whole, held: !this.unanswered.has(address) });
    } else if (method === 'Page.frameNavigated' && !params.frame.parentId) {
      this.opened.push(Date.now());
      // The browser may report no end for a request of the document before.
      this.asked.clear();
      for (const [key, one] of this.requests) {
        if (one.loaderId !== params.frame.loaderId) this.requests.delete(key);
      }
    } else if (['Network.loadingFinished', 'Network.loadingFailed'].includes(method) ||
      (method === 'Network.responseReceived' && !(this.requests.get(id) || {}).whole)) {
      if (!this.requests.delete(id)) return;
    } else {
      return;
    }
    this.changed();
  }

  // changed stops or starts the clock after a change of the requests.
  changed() {
    this.changedAt = Date.now();
    const held = [...this.requests.values()].some((one) => one.held);
    if (held === (this.standsSince !== null)) return;
    if (!held) {
      this.stoodMs += this.changedAt - this.standsSince;
      this.stands.push([this.standsSince, this.changedAt]);
    }
    this.standsSince = held ? this.changedAt : null;
  }

  // loading returns the time in ms that the clock of the page stood, because the app had not
  // answered.
  loading() {
    return this.stoodMs + (this.standsSince === null ? 0 : Date.now() - this.standsSince);
  }

  // idle returns what work returns, and keeps its time as one in which the player only waited.
  async idle(work) {
    const from = Date.now();
    try {
      return await work();
    } finally {
      const last = this.idles.at(-1);
      if (last && !this.acted && from - last[1] < SAME_WAIT_MS) last[1] = Date.now();
      else this.idles.push([from, Date.now()]);
      this.acted = false;
    }
  }

  // waits returns the times [from, to] in ms of Date.now, in order, in which the app had not
  // answered while the player only waited. A new document starts a new time: until then the
  // window shows the page before, and from then on the loading state of the new one.
  waits() {
    const stands = [];
    for (const [from, to] of [...this.stands, ...(this.standsSince === null ? []
      : [[this.standsSince, Date.now()]])]) {
      const last = stands.at(-1);
      if (last && from - last[1] <= SAME_LOAD_MS) last[1] = to;
      else stands.push([from, to]);
    }
    return this.idles.flatMap(([from, to]) => stands
      .map(([since, until]) => [Math.max(from, since), Math.min(to, until)])
      .filter(([one, other]) => one < other))
      .flatMap(([from, to]) => {
        const ends = [...this.opened.filter((one) => from < one && one < to), to];
        return ends.map((end, at) => [at ? ends[at - 1] : from, end]);
      });
  }

  // clock returns a function that returns what is left of ms. The clock stands while the app
  // has not answered, for LOAD_MS at most: then the open requests stop no clock any more.
  clock(ms) {
    const began = Date.now();
    const stood = this.loading();
    return () => {
      const loading = Math.min(this.loading() - stood, this.loadMs);
      if (loading === this.loadMs && this.standsSince !== null) {
        for (const one of this.requests.values()) {
          one.held = false;
          this.unanswered.add(one.address);
        }
        this.changed();
      }
      return began + ms + loading - Date.now();
    };
  }

  // shown returns text, a text of the page or the address of a request, as a reason shows it: in
  // one line of most characters, with none of SHELL and no invisible character, and '' for a
  // text that has the value of a variable in it, in any case, also encoded for an address.
  shown(text, most) {
    const line = (one) => one.replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
    const decoded = (one) => one.replace(/(%[0-9a-f]{2})+/gi, (codes) => (
      Buffer.from(codes.replace(/%/g, ''), 'hex').toString()));
    const has = [text, decoded(text), decoded(text.replace(/\+/g, ' '))]
      .map((one) => line(one).toLowerCase());
    const values = this.values.map((one) => line(one).toLowerCase()).filter(Boolean);
    if (values.some((one) => has.some((where) => where.includes(one)))) return '';
    const words = line(text.replace(SHELL, ''));
    return words.length > most ? `${words.slice(0, most - 3)}...` : words;
  }

  // open returns the words of a failed action for the oldest open request, or '' with none.
  open() {
    const [one] = this.requests.values();
    if (!one) return '';
    return `, and the app had not answered ${this.shown(one.address, 100) || 'a request'} for ` +
      `${Math.round((Date.now() - one.since) / 1000)} s`;
  }

  // quiet resolves once the page has asked the app for nothing for QUIET_MS from now and its
  // scripts are idle, or after ms, for a page that is never quiet, and returns whether the page
  // was quiet. A fetch counts for callMs, and later ones of its address for ms after that.
  async quiet(ms) {
    const began = Date.now();
    const holds = (one) => {
      if (!one.held || one.whole) return one.held;
      const age = Date.now() - one.since;
      if (age >= this.callMs) this.hung.add(one.address);
      return age < (this.hung.has(one.address) ? Math.min(ms, this.callMs) : this.callMs);
    };
    const still = () => Date.now() - Math.max(began, this.changedAt) >= QUIET_MS &&
      ![...this.requests.values()].some(holds);
    return Boolean(await this.poll(async () => {
      if (!still()) return null;
      await this.evaluate('new Promise((done) => requestIdleCallback(() => done()))');
      return still() ? true : null;
    }, ms));
  }

  // guard sets the origin of the page: from then on, the page fails the load of each document
  // of another origin. A second call with another origin throws, and so does a call with
  // another origin than that of the Browser, which sends no other request to the proxy.
  async guard(origin) {
    if (this.origin === origin) return;
    if (this.origin) throw new Error(`the page already has the origin ${this.origin}`);
    if (this.browser.origin !== origin) {
      throw new Error(`the browser blocks no request outside ${origin}: start it with ` +
        'new Browser(bin, { origin })');
    }
    this.origin = origin;
    await this.send('Fetch.enable',
      { patterns: [{ urlPattern: '*', resourceType: 'Document', requestStage: 'Request' }] });
  }

  // popup closes the new window of the target of sessionId, which the browser paused at its
  // start, and sets outside: the window may send no request, so it fails its first one and
  // takes the origin of that request.
  popup(sessionId, targetInfo) {
    if (!this.outside) this.outside = NEW_WINDOW;
    const browser = this.browser;
    let handler;
    let timer;
    const done = new Promise((resolve) => {
      handler = (message) => {
        if (message.sessionId !== sessionId || message.method !== 'Fetch.requestPaused') return;
        const { requestId, request } = message.params;
        browser.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' },
          sessionId).catch(() => {});
        const other = originOf(request.url);
        if (this.outside === NEW_WINDOW && other && other !== this.origin) this.outside = other;
        resolve();
      };
      browser.handlers.add(handler);
      timer = setTimeout(resolve, POPUP_MS);
    }).then(() => {
      clearTimeout(timer);
      browser.handlers.delete(handler);
      return browser.send('Target.closeTarget', { targetId: targetInfo.targetId });
    }).catch(() => {}).finally(() => this.popups.delete(done));
    this.popups.add(done);
    browser.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] },
      sessionId).then(() => browser.send('Runtime.runIfWaitingForDebugger', {}, sessionId))
      .catch(() => {});
  }

  // settled resolves once each new window of the page is closed.
  async settled() {
    await Promise.all([...this.popups]);
  }

  // paused lets a load of a document of origin go on, or with blank returns an empty document
  // for it, and fails any other.
  paused({ requestId, request }) {
    const other = originOf(request.url);
    if (this.blank && other === this.origin) {
      this.send('Fetch.fulfillRequest', { requestId, responseCode: 200,
        responseHeaders: [{ name: 'content-type', value: 'text/html' }] }).catch(() => {});
      return;
    }
    if (!this.origin || other === this.origin) {
      this.send('Fetch.continueRequest', { requestId }).catch(() => {});
      return;
    }
    if (!this.outside) this.outside = other || 'an address with no origin';
    this.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
      .catch(() => {});
  }

  send(method, params, ms) {
    return this.browser.send(method, params, this.sessionId, ms);
  }

  // goto opens url, and resolves once the page has loaded, or rejects after ms.
  async goto(url, ms = OPEN_MS) {
    await this.idle(() => this.load(url, ms));
    this.acted = true;
  }

  async load(url, ms) {
    const until = Date.now() + ms;
    const seconds = Math.ceil(ms / 1000);
    const before = this.loads;
    // The browser returns the result of Page.navigate once the server answers.
    const navigation = await this.send('Page.navigate', { url }, ms).catch((error) => {
      throw error.timedOut ? new Error(`the page did not answer within ${seconds} s`) : error;
    });
    if (navigation.errorText) throw new Error(`the page did not open: ${navigation.errorText}`);
    while (this.loads === before) {
      if (Date.now() > until) {
        throw new Error(`the page did not load within ${seconds} s${this.open()}`);
      }
      await sleep(POLL_MS);
    }
  }

  // evaluate returns the value of expression in the page. A page that is loading has no
  // context to run it in, and then evaluate rejects, as it does after ms.
  async evaluate(expression, ms) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true }, ms);
    if (exceptionDetails) {
      throw new Error((exceptionDetails.exception && exceptionDetails.exception.description) ||
        exceptionDetails.text);
    }
    return result.value;
  }

  // poll calls check until it returns a value other than null and undefined, and returns
  // that value, or null after ms on the clock of the page. A call that rejects, as during a
  // load, or that runs past ms, counts as none.
  poll(check, ms) {
    return this.idle(() => this.ask(check, ms));
  }

  async ask(check, ms) {
    const left = this.clock(ms);
    for (;;) {
      let value = null;
      try {
        value = await limited(check(), Math.max(left(), POLL_MS), 'late');
      } catch {
        // The page is loading: try again.
      }
      if (value !== null && value !== undefined) return value;
      if (left() < 0) return null;
      await sleep(POLL_MS);
    }
  }

  // locate returns the centre of the element of target once it stands still in the window, or
  // throws when it does not within ms. With only true it waits just until the element shows,
  // and scrolls nothing. With click true it returns the point for a click, once one reaches
  // the element. With stay true the page must also leave the element where the scroll put it.
  async locate(target, ms, only = false, click = false, stay = false) {
    let last = null;
    const found = await this.poll(async () => {
      last = await this.evaluate(
        `(${LOCATE})(${JSON.stringify(target)}, ${only}, ${click}, ${stay})`);
      return last && (last.why || last.covered || last.moved) ? null : last;
    }, ms);
    if (found && found.error) throw new Error(found.error);
    if (!found) {
      const { why, covered, label, moved } = last || {};
      const words = covered && this.shown(label, 40);
      const what = moved ? 'the page kept moving the element of the target for'
        : covered ? 'the element of the target is covered by ' +
          `<${covered.replace(SHELL, '')}>${words ? ` (${words})` : ''} after`
        : `${why ? `the element of the target ${why}` : 'no element of the target showed'} within`;
      throw new Error(`${what} ${ms / 1000} s${this.open()}`);
    }
    // The scroll moved the page. The target of a click needs no such mark: the ring shows it.
    if (stay) this.acted = true;
    return found;
  }

  // visible reports whether an element of target shows now.
  async visible(target) {
    try {
      const found = await this.evaluate(`(${LOCATE})(${JSON.stringify(target)}, true)`);
      return Boolean(found && !found.error);
    } catch {
      return false;
    }
  }

  // showMarks makes each later click draw the cursor and a ring in colour, as MARKS draws them,
  // for a film: colour when highlightOf takes it, else HIGHLIGHT.
  showMarks(colour) {
    this.marks = highlightOf(colour);
  }

  // mark draws the cursor at { x, y }, with ring the ring too. A page that cannot run the
  // script, as during a load, gets no marks, and the click goes on.
  async mark({ x, y }, ring) {
    this.pointer = { x, y };
    const args = JSON.stringify([x, y, this.marks, HIGHLIGHT, ring]);
    await this.evaluate(`(${MARKS})(...${args})`).catch(() => {});
  }

  // click clicks the element of target once the page is quiet, because a page can show the
  // element before its script takes a click. The first locate scrolls to it, which can load
  // more. The wait for quiet has its own ms, and with quiet false there is none.
  async click(target, ms, quiet = true) {
    await this.locate(target, ms);
    if (quiet) await this.quiet(ms);
    let { x, y } = await this.locate(target, ms, false, true);
    if (this.marks) {
      const { length } = this.idles;
      await this.mark({ x, y }, true);
      // The element can move while the ring spreads, so the click takes its place again.
      const again = await this.locate(target, ms, false, true);
      // The ring shows, so this search is a part of the click and no wait.
      this.idles.length = length;
      if (again.x !== x || again.y !== y) await this.mark(again, false);
      ({ x, y } = again);
    }
    this.acted = true;
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.send('Input.dispatchMouseEvent',
      { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent',
      { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  // here throws when the page is not on origin, when the focus is in a frame, or with
  // focused set, when the focus is not in the element that locate found last.
  async here(focused) {
    const now = await this.evaluate(FOCUSED);
    if (this.origin && now.origin !== this.origin) {
      throw new Error(`the page is on ${now.origin}, outside the app`);
    }
    if (now.frame) throw new Error('the focus is in a frame');
    if (focused && !now.focused) throw new Error('the focus is not in the element of the target');
  }

  // type clicks the element of target, then enters text as one input, only when the focus is
  // in that element and the page is on origin.
  async type(target, text, ms) {
    await this.click(target, ms);
    await this.here(true);
    await this.send('Input.insertText', { text });
  }

  async press(given) {
    const key = keyOf(given);
    if (!key) throw new Error('the key is none that press takes');
    this.acted = true;
    await this.here(false);
    const event = { key: key.key, code: key.code, windowsVirtualKeyCode: key.keyCode,
      nativeVirtualKeyCode: key.keyCode, modifiers: key.modifiers };
    await this.send('Input.dispatchKeyEvent',
      { type: key.text ? 'keyDown' : 'rawKeyDown', ...event, text: key.text });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  }

  // waitText resolves once the text of the page contains text, or rejects after ms.
  async waitText(text, ms) {
    const found = await this.poll(async () => ((await this.evaluate(
      `Boolean(document.body && document.body.innerText.includes(${JSON.stringify(text)}))`))
      ? true : null), ms);
    if (!found) {
      throw new Error(`the page showed no such text within ${ms / 1000} s${this.open()}`);
    }
    // The page can take the text away during the next wait, which keeps its own first second.
    this.acted = true;
  }

  // resize sets the width of the window of the page, in px, and keeps its height.
  resize(width) {
    this.acted = true;
    return this.send('Emulation.setDeviceMetricsOverride',
      { width, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  }

  // reopen leaves the page as a browser that a person closed and opened again: an empty page, with
  // no cookie that ends with the browser and no sessionStorage of origin. The other cookies,
  // localStorage and the width stay. It keeps the tab, so guard and a screencast go on. Each
  // page that it opens has ms to load. The browser clears the sessionStorage of an origin only
  // from a document of it, and a page can write to it as it closes, so an empty document of
  // origin clears it after that.
  async reopen(ms) {
    await this.goto('about:blank', ms);
    const { cookies } = await this.browser.send('Storage.getCookies',
      { browserContextId: this.browserContextId });
    for (const { name, domain, path: at, partitionKey } of cookies.filter((one) => one.session)) {
      await this.send('Network.deleteCookies', { name, domain, path: at, partitionKey });
    }
    // A service worker of the app would answer in place of paused.
    await this.send('Network.enable');
    await this.send('Network.setBypassServiceWorker', { bypass: true });
    this.blank = true;
    try {
      await this.goto(`${this.origin}/`, ms);
      await this.evaluate('sessionStorage.clear()', ms);
      await this.goto('about:blank', ms);
    } finally {
      this.blank = false;
      await this.send('Network.setBypassServiceWorker', { bypass: false });
    }
    await this.send('Page.resetNavigationHistory');
  }

  // status returns the HTTP status of the document that the page shows, or 0 when the browser
  // gives none.
  async status() {
    return Number(await this.evaluate(
      '(performance.getEntriesByType("navigation")[0] || {}).responseStatus')) || 0;
  }

  // watchImages counts the image requests of the page from then on, for showImages.
  async watchImages() {
    this.images = new Set();
    this.scrollEnd = null;
    await this.send('Network.enable');
  }

  // showImages makes the images of the whole page load, as a visit does: many load only once
  // they come near the window. It scrolls from the top to the end, also to an end that moves
  // down as images with no size load, and back to where the page was. For a page that grows
  // without end, it stops at half of ms, or at GROWTH times the height that the page had after
  // watchImages, which comes first. Then it waits until each image request has an answer or
  // failed. It takes at most ms, and up to SETTLE_MS each for the way back and for what moves.
  // It never rejects: an image that has no answer by then stays as it is.
  async showImages(ms) {
    const until = Date.now() + ms;
    const half = until - ms / 2;
    const left = () => Math.max(until - Date.now(), SETTLE_MS);
    const height = '(document.scrollingElement || document.documentElement).scrollHeight';
    const go = (x, y) => this.evaluate(
      `scrollTo({ left: ${x}, top: ${y}, behavior: 'instant' }), ${height}`, left());
    let from = null;
    try {
      // The frame lets the page take a new width first.
      from = await this.evaluate('new Promise((done) => requestAnimationFrame(() => done({ ' +
        `x: scrollX, y: scrollY, step: innerHeight, end: ${height} })))`, left());
      this.scrollEnd = this.scrollEnd || from.end * GROWTH;
      let { end } = from;
      for (let at = 0; at < this.scrollEnd && Date.now() < half;) {
        if (at < end) {
          end = await go(from.x, at);
          const parts = Math.ceil((end - at) / from.step);
          await sleep(Math.min(LINGER_MS, (half - Date.now()) / parts));
          at += from.step;
        } else {
          end = await this.evaluate(height, left());
          if (at >= end && !this.images.size) break;
          if (at >= end) await sleep(POLL_MS);
        }
      }
    } catch {
      // The page is busy: the picture shows what it has.
    }
    if (from) await go(from.x, from.y).catch(() => {});
    // An answer can start the next request, so none is open twice in a row.
    for (let quiet = 0; quiet < 2 && Date.now() < until; quiet += 1) {
      await sleep(POLL_MS);
      if (this.images.size) quiet = -1;
    }
    // A header can move on the way back, and an image can fade in. An endless one stays out.
    await this.evaluate('Promise.all([...Array.from(document.images, (one) => one.complete && ' +
      'one.decode()), ...document.getAnimations().filter((one) => one.playState === ' +
      '"running" && Number.isFinite(one.effect.getComputedTiming().endTime)).map((one) => ' +
      'one.finished)].map((one) => Promise.resolve(one).catch(() => {}))).then(() => {})',
    SETTLE_MS).catch(() => {});
  }

  // whole returns the parameters of Page.captureScreenshot for the page from its top to its
  // end, also below the window, at the width of the window.
  async whole() {
    const { cssContentSize: size, cssLayoutViewport: view } =
      await this.send('Page.getLayoutMetrics');
    const width = await this.evaluate('window.innerWidth');
    return { captureBeyondViewport: true, clip: { x: 0, y: 0, width,
      height: Math.max(view.clientHeight, Math.ceil(size.height)), scale: 1 } };
  }

  // screenshot returns the PNG, or with format jpeg the JPEG, of the window of the page, or
  // with whole true of the whole page, as a Buffer. The marks of a film show only with marks
  // true, as in a frame of the film. shortcut: the film can have a frame without the marks
  // while a picture is taken; replace when a reviewer reports the flicker.
  async screenshot(format = 'png', { marks = false, whole = false } = {}) {
    const hide = Boolean(this.marks) && !marks;
    const shown = (value) => this.evaluate(`(${MARKS})(...${JSON.stringify(
      [0, 0, null, null, false, value])})`).catch(() => {});
    if (hide) await shown(false);
    try {
      const { data } = await this.send('Page.captureScreenshot',
        { format, quality: 80, ...(whole ? await this.whole() : {}) });
      return Buffer.from(data, 'base64');
    } finally {
      if (hide) await shown(true);
    }
  }

  // screencast calls onFrame with the JPEG, a Buffer, of each frame that the page paints, until
  // the function that it resolves to is called. It acknowledges each frame, because the
  // browser sends the next only then. A page that paints nothing sends no frame.
  async screencast(onFrame) {
    const handler = (message) => {
      if (message.sessionId !== this.sessionId || message.method !== 'Page.screencastFrame') return;
      this.send('Page.screencastFrameAck', { sessionId: message.params.sessionId })
        .catch(() => {});
      onFrame(Buffer.from(message.params.data, 'base64'));
    };
    this.browser.handlers.add(handler);
    await this.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: WIDTH,
      maxHeight: HEIGHT, everyNthFrame: 1 });
    return async () => {
      this.browser.handlers.delete(handler);
      await this.send('Page.stopScreencast').catch(() => {});
    };
  }

  async close() {
    this.browser.handlers.delete(this.handler);
    this.browser.pages.delete(this.browserContextId);
    await this.browser.send('Target.disposeBrowserContext',
      { browserContextId: this.browserContextId }).catch(() => {});
  }
}

module.exports = { BROWSERS, BROWSER_START_MS: START_MS, Browser, FLAGS, HEIGHT, HIGHLIGHT,
  LOAD_MS, NEW_WINDOW, OPEN_MS, Page, findBrowser, highlightOf, keyOf, limited, originOf,
  sandboxFlags };
