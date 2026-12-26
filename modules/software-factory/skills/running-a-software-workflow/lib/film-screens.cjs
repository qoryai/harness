// The screens of the film of a work item: before each scenario, one says which it is and what
// the viewer sees next. As a program, it reads { browser, browserMs, screens } as JSON on
// stdin, screens with { file, html } each, and writes each screen as a JPEG of the window of a
// film. Only a test sets browserMs, the time for the browser to start.
'use strict';

const fs = require('node:fs');

const { Browser } = require('./browser.cjs');

// A screen stays 1 s and 1 s more for each 4 words, from 4 to 8 s.
const LEAST_MS = 4000;
const MOST_MS = 8000;
const WORDS_PER_SECOND = 4;

const escaped = (text) => text.replace(/[&<>"']/g, (one) => `&#${one.charCodeAt(0)};`);

// screenMs returns the time in ms of the screen with title and intro.
function screenMs(title, intro = '') {
  const words = `${title} ${intro}`.split(/\s+/).filter(Boolean).length;
  return Math.min(Math.max(1000 + words * 1000 / WORDS_PER_SECOND, LEAST_MS), MOST_MS);
}

// screenHtml returns the page of the screen of the scenario at place, from 1, of count in the
// film. title and intro are data: they are escaped, and the policy lets the page load nothing.
// Each size is in em of .m, which FIT makes smaller for a long text.
function screenHtml({ place, count, title, intro }) {
  return `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
html,body{margin:0;height:100%;overflow:hidden}
body{background:#14161a;color:#f3f4f6;font-family:-apple-system,"Helvetica Neue",Arial,sans-serif}
.m{position:absolute;left:140px;right:140px;top:50%;transform:translateY(-54%);
  font-size:10px;overflow-wrap:anywhere}
.n{font-size:2.2em;color:#9aa3af;margin-bottom:1em}
h1{font-size:5.2em;line-height:1.15;margin:0;font-weight:650;letter-spacing:-.01em}
p{font-size:3em;line-height:1.5;margin:1em 0 0;color:#d6dae0;max-width:900px}
</style><div class="m"><div class="n">Scenario ${place} of ${count}</div><h1>${escaped(title)}</h1>${
  intro ? `<p>${escaped(intro)}</p>` : ''}</div>`;
}

// The script that makes the text smaller until it is at most 620 px high.
const FIT = `(() => {
  const all = document.querySelector('.m');
  for (let size = 10; size > 3 && all.offsetHeight > 620; size -= 0.5) {
    all.style.fontSize = size + 'px';
  }
})()`;

async function draw({ browser: bin, browserMs, screens }) {
  const browser = new Browser(bin);
  try {
    await browser.start(browserMs);
    const page = await browser.page();
    for (const { file, html } of screens) {
      await page.goto(`data:text/html;base64,${Buffer.from(html).toString('base64')}`);
      await page.evaluate(FIT);
      fs.writeFileSync(file, await page.screenshot('jpeg'), { flag: 'wx' });
    }
  } finally {
    await browser.stop();
  }
}

if (require.main === module) {
  draw(JSON.parse(fs.readFileSync(0, 'utf8'))).catch((error) => {
    process.stderr.write(`${String((error && error.message) || error).split('\n')[0]}\n`);
    process.exitCode = 1;
  });
}

module.exports = { screenHtml, screenMs };
