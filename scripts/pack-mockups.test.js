// Tests of the pack script of designing-mockups. scripts/check.sh runs them.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const script = path.join(__dirname,
  '../modules/software-factory/skills/designing-mockups/pack-mockups.cjs');
const pack = require(script);

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pack-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const write = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
};

// The shared cases of contract.md, copied byte for byte from Qory Apiary's side.
const casesFile = path.join(__dirname, 'testdata', 'mockup-cases.md');
const cases = fs.readFileSync(casesFile, 'utf8');
const template = /```\n(<!doctype html>[^\n]*)\n```/.exec(cases)[1];
const pageOf = (place, snippet) => template
  .replace('{head}', place === 'head' ? snippet : '')
  .replace('{body}', place === 'body' ? snippet : '');
const ids = new Set(['start', 'next']);
const check = (page) => pack.checkPage(page, { file: 'start.html', ids, title: 'Start' }).findings;

test('every line of each cases block in mockup-cases.md passes', async (t) => {
  const lines = [...cases.matchAll(/```cases\n([\s\S]*?)```/g)]
    .flatMap((block) => block[1].split('\n').filter(Boolean));
  assert.equal(lines.length, 164);
  for (const line of lines) {
    const [, verdict, place, snippet] = /^(allowed|refused) (head|body) (.*)$/.exec(line);
    await t.test(line, () => {
      const findings = check(pageOf(place, snippet));
      if (verdict === 'allowed') assert.deepEqual(findings, []);
      else assert.ok(findings.length > 0, 'no finding');
    });
  }
});

test('a page with 1,000 <use> elements is allowed, and one with 1,001 is refused', () => {
  const uses = (n) => pageOf('body', '<svg><defs><path id="p" d="M0 0"/></defs>'
    + `${'<use href="#p"/>'.repeat(n)}</svg>`);
  assert.deepEqual(check(uses(1000)), []);
  assert.match(check(uses(1001)).join('\n'), /at most 1000 <use>/);
});

test('a fragment with % is refused, and a fragment matches an id byte for byte', () => {
  const page = (href) => pageOf('body', '<svg><defs><path id="p" d="M0 0"/>'
    + `<use id="u" href="#p"/></defs><use href="${href}"/></svg>`);
  assert.match(check(page('#%75')).join('\n'), /#<id> of this page, with no %/);
  assert.match(check(page('#u')).join('\n'), /no <use> and contains none/);
  assert.deepEqual(check(page('#U')), []);
  const fill = (target) => pageOf('body', `<svg><defs>${target}</defs>`
    + '<rect fill="url(#g)" stroke="url(&quot;#g&quot;)" width="1" height="1"/></svg>');
  assert.deepEqual(check(fill('<linearGradient id="g"><stop offset="0"/></linearGradient>')), []);
  assert.notDeepEqual(check(fill('<symbol id="g"/>')), []);
  assert.notDeepEqual(check(fill('<radialGradient id="G"/>')), []);
});

test('nested patterns, masks, clip paths and % ids are refused', () => {
  const svg = (inner) => pageOf('body', `<svg width="9" height="9"><defs>${inner}</defs></svg>`);
  const pages = [
    '<path id="L0%" d="M0 0"/><g id="L1%"><use href="#%4C0%"/></g>',
    '<pattern id="P0" width="1" height="1"><path d="M0 0"/></pattern>'
      + '<pattern id="P1" width="1" height="1"><rect fill="url(#P0)" width="1" height="1"/>'
      + '</pattern>',
    '<mask id="M0"><rect width="1" height="1"/></mask>'
      + '<mask id="M1"><rect mask="url(#M0)" width="1" height="1"/></mask>',
    '<clipPath id="C0"><rect width="1" height="1"/></clipPath>'
      + '<clipPath id="C1"><rect style="clip-path:url(#C0)" width="1" height="1"/></clipPath>',
  ];
  for (const inner of pages) assert.notDeepEqual(check(svg(inner)), [], inner);
  assert.notDeepEqual(check(pageOf('body', '<div style="clip-path:url(#c)">x</div>')), []);
});

test('keyword and address values compare by the contract', () => {
  assert.deepEqual(check(pageOf('body', '<input type="CHECKBOX">')), []);
  assert.notDeepEqual(check(pageOf('body', '<input type="chec\u212Abox">')), []);
  assert.notDeepEqual(check(pageOf('head', '<style>.a{background:url("d ata:image/png;base64,AA")}'
    + '</style>')), []);
  // The title is trimmed of ASCII white space only, as a browser trims it.
  assert.notDeepEqual(check(template.replace('<title>Start', '<title>Start&nbsp;')
    .replace('{head}', '').replace('{body}', '')), []);
});

test('the page of the cases with both places empty is allowed', () => {
  assert.deepEqual(check(pageOf('body', '')), []);
});

test('a page with no <title> is refused, and white space in the title is collapsed', () => {
  const untitled = '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>';
  assert.notDeepEqual(check(untitled), []);
  assert.deepEqual(check(template.replace('<title>Start</title>', '<title> \n Start \n </title>')
    .replace('{head}', '').replace('{body}', '')), []);
});

// version returns the files of a version whose screens are start and next, each linking to
// the other, with startPage as the page of start.
function version(startPage, extra = {}) {
  const page = (title, to) => `<!doctype html><html lang="en"><head><meta charset="utf-8">`
    + `<title>${title}</title></head><body><a href="${to}.html">${title}</a></body></html>`;
  const screens = {
    start: 'start',
    screens: [
      {
        id: 'start', title: 'Start', file: 'start.html', criteria: [],
        links: [{ to: 'next', label: 'Next' }],
      },
      {
        id: 'next', title: 'Next', file: 'next.html', criteria: ['ac-1'],
        links: [{ to: 'start', label: 'Start' }],
      },
    ],
    ...extra,
  };
  return new Map([
    ['screens.json', Buffer.from(JSON.stringify(screens))],
    ['start.html', Buffer.isBuffer(startPage) ? startPage : Buffer.from(page('Start', 'next'))],
    ['next.html', Buffer.from(page('Next', 'start'))],
  ]);
}

test('a page with a byte order mark, or with a byte that is not UTF-8, is refused', () => {
  const good = version().get('start.html');
  assert.deepEqual(pack.checkVersion(version()), []);
  const bom = Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), good]);
  assert.match(pack.checkVersion(version(bom)).join('\n'), /byte order mark/);
  const ff = Buffer.concat([good, Buffer.from([0xFF])]);
  assert.match(pack.checkVersion(version(ff)).join('\n'), /UTF-8/);
});

test('a page of 1 MiB is allowed, and one byte more is refused', () => {
  const head = '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    + '<title>Start</title></head>'
    + '<body><a href="next.html">Next</a><!--';
  const tail = '--></body></html>';
  const fill = (size) => Buffer.from(head + 'x'.repeat(size - head.length - tail.length) + tail);
  assert.equal(fill(pack.MAX_PAGE_BYTES).length, 1024 * 1024);
  assert.deepEqual(pack.checkVersion(version(fill(pack.MAX_PAGE_BYTES))), []);
  const over = pack.checkVersion(version(fill(pack.MAX_PAGE_BYTES + 1)));
  assert.match(over.join('\n'), /Cut the page/);
});

test('the parser refuses each page that it cannot read for certain', () => {
  const refused = [
    ['body', '<div/onclick="x()">x</div>'],
    ['body', '<div class="a"onclick="x()">x</div>'],
    ['body', '<div class=a"b>x</div>'],
    ['body', '<div class="a" class="b">x</div>'],
    ['body', '<div title="&copy;">x</div>'],
    ['body', '<div title="R&D">x</div>'],
    ['body', '<div title="&#0;">x</div>'],
    ['body', '<div title="&#x80;">x</div>'],
    ['body', '<div title="&#xD800;">x</div>'],
    ['body', '<div title="&#1;">x</div>'],
    ['body', '<div title="&#;">x</div>'],
    ['body', '<!--x--!><p>x</p>-->'],
    ['body', '<!-->'],
    ['body', '<!--->'],
    ['body', '<!-- open'],
    ['body', '<?xml version="1.0"?>'],
    ['body', '<![CDATA[x]]>'],
    ['body', '<!ELEMENT x>'],
    ['body', '</>'],
    ['body', '</div foo>'],
    ['body', '<div>x</span>'],
    ['body', '<div>x'],
    ['body', '<div'],
    ['body', '<div/>'],
    ['body', '<br></br>'],
    ['body', '<p><div>x</div></p>'],
    ['body', '<p><span><ul><li>x</li></ul></span></p>'],
    ['body', '<table><div>x</div></table>'],
    ['body', '<table>text</table>'],
    ['body', '<table><tr><td>x</td></tr></table>'],
    ['body', '<dl><dd><div><dd>x</dd></div></dd></dl>'],
    ['body', '<dl><dt><span><div><dt>x</dt></div></span></dt></dl>'],
    ['body', '<li>x</li>'],
    ['body', '<ul><span><li>x</li></span></ul>'],
    ['body', '<a href="next.html"><a href="next.html">x</a></a>'],
    ['body', '<button><button>x</button></button>'],
    ['body', '<h1><h2>x</h2></h1>'],
    ['body', '<svg><title><b>x</b></title></svg>'],
    ['body', '<svg><p>x</p></svg>'],
    ['body', '<style>p{}'],
    ['body', '<title>Again</title>'],
    ['body', '<meta charset="utf-8">'],
    ['head', '<div>x</div>'],
    ['head', 'text'],
    ['body', `x${String.fromCharCode(1)}y`],
    ['body', `x${String.fromCharCode(0)}y`],
    ['body', `x${String.fromCharCode(0x85)}y`],
  ];
  for (const [place, snippet] of refused) {
    assert.ok(check(pageOf(place, snippet)).length > 0, snippet);
  }
  assert.ok(check(`${template}<p>x</p>`.replace('{head}', '').replace('{body}', '')).length > 0);
  assert.ok(check('<!doctype html><html><head><title>Start</title></head><body>').length > 0);
  assert.ok(check('<!doctype html><title>Start</title><p>x</p>').length > 0);
});

test('a <select>, <option> or <optgroup> is refused, with a <button> as the fix', () => {
  const fix = (name) => `Draw the drop-down list as a <button type="button"> in place of `
    + `<${name}>: start.html line 1.`;
  assert.deepEqual(check(pageOf('body', '<select><div><a href="https://example.com/">x</a>'
    + '</div></select>')), [fix('select')]);
  assert.deepEqual(check(pageOf('body', '<p><option>x</option></p>')), [fix('option')]);
  assert.deepEqual(check(pageOf('body', '<div><OPTGROUP label="G"></OPTGROUP></div>')),
    [fix('OPTGROUP')]);
  // In an SVG drawing, select is an element name that SVG does not have.
  assert.deepEqual(check(pageOf('body', '<svg><select/></svg>')),
    ['Remove the <select> element, which a mockup page may not contain: start.html line 1.']);
});

test('an li or dd with no end tag before the next one names the end tag', () => {
  assert.match(check(pageOf('body', '<ul><li>a<li>b</li></li></ul>')).join('\n'),
    /^Close the <li> before the next one/);
  assert.match(check(pageOf('body', '<ul><li><span><li>b</li></span></li></ul>')).join('\n'),
    /^Close the <li> before the next one/);
  assert.match(check(pageOf('body', '<dl><dd>a<dd>b</dd></dd></dl>')).join('\n'),
    /^Close the open <dd> or <dt> before <dd>/);
  assert.deepEqual(check(pageOf('body', '<ul><li><ul><li>b</li></ul></li></ul>')), []);
});

test('the parser reads what a browser reads the same way', () => {
  const allowed = [
    ['body', '<svg><text><![CDATA[a<b]]></text></svg>'],
    ['body', '<p>a < b &amp; c &copy; d</p>'],
    ['body', '<div title="a &amp; b &lt; &#65; &#x42;">x</div>'],
    ['body', '<div title=plain>x</div>'],
    ['body', '<DIV CLASS="a">x</DIV>'],
    ['body', '<br/><hr><img alt="x"/>'],
    ['body', '<textarea name="t"><p>not a tag</p></textarea>'],
    ['head', '<style>p::after{content:"</p>"}</style >'],
    ['body', '<ul><li><ul><li>x</li></ul></li></ul>'],
    ['body', '<dl><div><dt>a</dt><dd>b</dd></div></dl>'],
    ['body', '<table><tbody><tr><td>x</td></tr></tbody></table>'],
    ['body', '<dl><dd><dl><dt>a</dt><dd>b</dd></dl></dd></dl>'],
    ['body', '<p><button><div>x</div></button></p>'],
    ['body', '<svg><g><rect width="1" height="1"/></g></svg>'],
    ['head', '<!-- a comment -->'],
  ];
  for (const [place, snippet] of allowed) {
    assert.deepEqual(check(pageOf(place, snippet)), [], snippet);
  }
});

test('a reference in an attribute value is decoded before the rules compare it', () => {
  const { elements } = pack.parseHtml(pageOf('body', '<div title="&#106;ava&#x09;&amp;">x</div>'));
  assert.equal(elements.find((el) => el.lname === 'div').attrs[0].value, 'java\t&');
  assert.equal(pack.decodeRefs('&#106avascript').value, 'javascript');
  assert.ok(pack.decodeRefs('&copy;').bad);
  assert.equal(pack.decodeRefs('a & b').value, 'a & b');
});

test('the CSS rules hold against comments, strings and escapes', () => {
  const css = (text) => pack.cssRefusals(text, 'sheet');
  assert.ok(css('.a{content:"/*"} .b{background:url(https://example.com/a.png)} '
    + '.c{content:"*/"}').length);
  assert.ok(css('.a{background:url(a.png/*)} .b{x:url(https://example.com/a.png) /**/}').length);
  assert.ok(css('@\\69mport "a.css";').length);
  assert.ok(css('@-moz-document url-prefix(){}').length);
  assert.ok(css('.a{background:URL(https://example.com/a.png)}').length);
  assert.ok(css('.a{background:url(a b)}').length);
  assert.ok(css('.a{content:"open\n}').length);
  assert.ok(css('.a{x:1} /* open').length);
  assert.ok(css('.a{background:src("https://example.com/a.png")}').length);
  assert.ok(css('.a{background:-moz-element(#x)}').length);
  assert.ok(css('.a{background:url("java\\9 script:x")}').length);
  assert.ok(css('.a{background:url(data:image/png;charset=x;base64,AAAA)}').length);
  assert.deepEqual(css('html{scroll-behavior:smooth;overscroll-behavior:none}'), []);
  assert.deepEqual(css('.a{background:linear-gradient(#fff,#000);width:calc(1px + 2%)}'), []);
  assert.deepEqual(css('@media (min-width:10px){.a{color:red}} @font-face{src:local(x)}'), []);
  assert.deepEqual(css('.a{background:url(DATA:IMAGE/PNG;BASE64,AAAA)}'), []);
  assert.ok(pack.cssRefusals('url(data:image/png;base64,AAAA)', 'fragment').length);
  assert.deepEqual(pack.cssRefusals('url(#g) red', 'fragment'), []);
});

test('the text search finds properties and most functions outside strings only', () => {
  for (const css of ['.behavior-note{color:red}', '.a{font-family:"Element("}',
    '.a::after{content:"image( behavior:"}', 'html{scroll-behavior:smooth}']) {
    assert.deepEqual(pack.cssRefusals(css, 'sheet'), [], css);
  }
  for (const css of ['.a{behavior:url(x.htc)}', '.a{-moz-binding : x}', '.a{b:\\61ttr(x)}',
    '.a::after{content:"javascript:x"}']) {
    assert.notDeepEqual(pack.cssRefusals(css, 'sheet'), [], css);
  }
});

test('a /* inside a CSS string starts no comment for the text search', () => {
  assert.deepEqual(check(pageOf('head', '<style>a{content:"/*"}b{content:"url(x)"}'
    + 'c{content:"*/"}</style>')),
  ['Use only a data: picture or {{checkout}}/<path> in CSS: start.html line 1, "x".']);
  assert.deepEqual(check(pageOf('head', '<style>a{content:"/*"}b{content:"@import x"}'
    + 'c{content:"*/"}</style>')), ['Remove the CSS rule @import: start.html line 1.']);
  const fonts = 'a{content:"/*"}b{font-family:"Element("}c{content:"*/"}';
  assert.deepEqual(check(pageOf('head', `<style>${fonts}</style>`)), []);
  // A real comment between two tokens is still removed: u/**/rl( reads as url(.
  assert.deepEqual(pack.cssRefusals('a{b:u/**/rl(x)}', 'sheet'),
    [[0, 'Use only a data: picture or {{checkout}}/<path> in CSS', 'x']]);
});

test('a quoted CSS address is compared as written, with no trimming', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const ends = (written) => 'Remove the whitespace at the ends of the quoted address: '
    + `start.html line 1, ${written}.`;
  for (const [css, written] of [[`.a{background:url(" ${png}")}`, `" ${png}"`],
    [`.a{background:url("${png}\t")}`, `"${png} "`], [`.a{background:SRC(' ${png}')}`, `' ${png}'`],
    [`.a{background:url("\\20 ${png}")}`, `"\\20 ${png}"`]]) {
    assert.deepEqual(check(pageOf('head', `<style>${css}</style>`)), [ends(written)], css);
  }
  assert.deepEqual(check(pageOf('body', `<p style="background:url('${png} ')">x</p>`)),
    [ends(`'${png} '`)]);
  const font = 'data:font/woff2;base64,d09GMmZvbnQ=';
  assert.deepEqual(check(pageOf('head',
    `<style>@font-face{font-family:f;src:src("${font} ")}</style>`)), [ends(`"${font} "`)]);
  // An unquoted address keeps an escaped space at its end.
  assert.deepEqual(check(pageOf('head', `<style>.a{background:url(${png}\\20)}</style>`)), [
    'Remove the escaped whitespace at the ends of the address in url(): start.html '
      + `line 1, url(${png}\\20).`]);
  // The text search shows a quoted address inside a CSS string as written, in its case.
  assert.deepEqual(pack.cssRefusals(`.a{content:"URL(' Data:x')"}`, 'sheet'),
    [[0, 'Remove the whitespace at the ends of the quoted address', { written: "' Data:x'" }]]);
  // Whitespace around the string, and around an unquoted address, is allowed.
  for (const css of [`.a{background:url( "${png}" )}`, `.a{background:url( ${png} )}`,
    `@font-face{font-family:f;src:src( "${font}" )}`]) {
    assert.deepEqual(check(pageOf('head', `<style>${css}</style>`)), [], css);
  }
  // A loaded sheet keeps such a data: address trimmed, and drops what still fails.
  const where = fixture('sheet-spaces', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'),
    `.c{background:url(" ${png}")}.d{background:url(" https://example.com/x.png ")}`);
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out);
  assert.deepEqual(done.err.split('\n').filter(Boolean),
    ['Dropped: " https://example.com/x.png " in assets/app.css']);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.match(start, new RegExp(`\\.c\\{background:url\\(${png.replace(/[+/]/g, '\\$&')}\\)\\}`));
});

test('a loaded sheet inlines only an @import that a browser loads', () => {
  const where = fixture('sheet-imports', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'), [
    '@import -webkit-url("base.css");', '@-webkit-import "base.css";', '@import src("base.css");',
    '@IMPORT url(base.css);', '.e{background:url()}.f{background:url( )}'].join('\n'));
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out);
  assert.deepEqual(done.err.split('\n').filter(Boolean), [
    'Dropped: @import -webkit-url("base.css"); in assets/app.css',
    'Dropped: @-webkit-import "base.css"; in assets/app.css',
    'Dropped: @import src("base.css"); in assets/app.css',
    'Dropped: url() in assets/app.css', 'Dropped: url( ) in assets/app.css']);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  const gif = 'url(data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7)';
  assert.ok(start.includes(`<style data-sheet="assets/app.css">\n\n\n.base{color:#123}\n\n`
    + `.e{background:${gif}}.f{background:${gif}}</style>`), start);
  // In the page's own CSS, the check refuses each of these forms, as before.
  for (const css of ['@import -webkit-url("x.css");', '@-webkit-import "x.css";',
    '@import src("x.css");']) {
    assert.notDeepEqual(check(pageOf('head', `<style>${css}</style>`)), [], css);
  }
});

test('a loaded sheet inlines an @import only before every other rule', () => {
  const where = fixture('sheet-import-order', { 'start.html': START, 'detail.html': DETAIL });
  const assets = path.join(where.checkout, 'assets');
  write(path.join(assets, 'app.css'), ['@charset "utf-8";', '@layer a, b;', '<!-- -->',
    '@import "b1.css";', '/* x */', '@import url(b2.css);', '.x{color:red}',
    '@import "b3.css";'].join('\n'));
  write(path.join(assets, 'b1.css'), '.b1{color:#111}');
  write(path.join(assets, 'b2.css'),
    '@layer c{.c{color:#222}}\n@import "b3.css";\n.b2{color:#222}');
  write(path.join(assets, 'b3.css'), '.b3{color:#333}');
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out + done.err);
  // In b2.css the @import follows an @layer block; in app.css it follows .x.
  assert.deepEqual(done.err.split('\n').filter(Boolean), [
    'Dropped: @import "b3.css"; in b2.css of assets/app.css',
    'Dropped: @import "b3.css"; in assets/app.css']);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.ok(start.includes('<style data-sheet="assets/app.css">@charset "utf-8";\n@layer a, b;\n'
    + '<!-- -->\n.b1{color:#111}\n/* x */\n@layer c{.c{color:#222}}\n\n.b2{color:#222}\n'
    + '.x{color:red}\n</style>'), start);
  assert.doesNotMatch(start, /\.b3/);
});

test('a loaded sheet drops an @import with a block, block and all', () => {
  const where = fixture('sheet-import-block', { 'start.html': START, 'detail.html': DETAIL });
  const assets = path.join(where.checkout, 'assets');
  write(path.join(assets, 'app.css'),
    '@import "b1.css" {.z{color:red}}@import "b2.css";.y{color:blue}');
  write(path.join(assets, 'b1.css'), '.b1{color:#111}');
  write(path.join(assets, 'b2.css'), '.b2{color:#222}');
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out + done.err);
  // The dropped rule is invalid, so the @import after it still loads.
  assert.equal(done.err, 'Dropped: @import "b1.css" {.z{color:red}} in assets/app.css\n');
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.ok(start.includes(
    '<style data-sheet="assets/app.css">.b2{color:#222}.y{color:blue}</style>'), start);
});

test('a ; or { inside ( ), [ ] or a function ends no @import', () => {
  const where = fixture('sheet-import-parens', { 'start.html': START, 'detail.html': DETAIL });
  const assets = path.join(where.checkout, 'assets');
  write(path.join(assets, 'app.css'), '@import "b1.css" (;) ; @import "b1.css";\n'
    + '@import url("b1.css") [;] f(;{}) x;\n.y{color:blue}');
  write(path.join(assets, 'b1.css'), '.b1{color:#111}');
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out + done.err);
  assert.equal(done.err, '');
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.ok(start.includes('<style data-sheet="assets/app.css">@media (;){.b1{color:#111}} '
    + '.b1{color:#111}\n@media [;] f(;{}) x{.b1{color:#111}}\n.y{color:blue}</style>'), start);
});

test('an @import whose media list opens a block to the end of the sheet is dropped', () => {
  const where = fixture('sheet-import-open', { 'start.html': START, 'detail.html': DETAIL });
  const assets = path.join(where.checkout, 'assets');
  write(path.join(assets, 'app.css'), '@import "b1.css" (a{);\n.y{color:blue}');
  write(path.join(assets, 'b1.css'), '.b1{color:#111}');
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out + done.err);
  assert.equal(done.err, 'Dropped: @import "b1.css" (a{); .y{color:blue} in assets/app.css\n');
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.ok(start.includes('<style data-sheet="assets/app.css"></style>'), start);
});

test('imports of the same sheet at each level stop at the limit of sheets', () => {
  const where = fixture('sheet-fan-out', { 'start.html': START, 'detail.html': DETAIL });
  const assets = path.join(where.checkout, 'assets');
  // Each level imports the next one 6 times: 6 ** 8 sheets without the limit.
  for (let level = 0; level < 8; level += 1) {
    write(path.join(assets, level ? `s${level}.css` : 'app.css'),
      `@import "s${level + 1}.css";\n`.repeat(6));
  }
  write(path.join(assets, 's8.css'), '.q{color:red}');
  const started = Date.now();
  const done = run(where, packArgs(where));
  assert.ok(Date.now() - started < 2000, `${Date.now() - started} ms`);
  assert.ok(red(done));
  assert.equal(done.out, 'Import fewer sheets: with their imports, the sheets of the page are '
    + 'more than 1,000: start.html line 4, "{{checkout}}/assets/app.css".\n'
    + 'Packed nothing: 1 finding.\n');
  assert.equal(done.err, '');
});

test('the sheets of a page and their pictures stop at the limit of a page', () => {
  const big = Buffer.concat([PNG, Buffer.alloc(300 * 1024)]);
  for (const [name, css] of [
    ['imports', `@import "b1.css";\n`.repeat(3)], ['pictures', '.a{background:url(big.png)}'
      + '.b{background:url(big.png)}.c{background:url(big.png)}'],
  ]) {
    const where = fixture(`sheet-bytes-${name}`, { 'start.html': START, 'detail.html': DETAIL });
    const assets = path.join(where.checkout, 'assets');
    write(path.join(assets, 'app.css'), css);
    write(path.join(assets, 'b1.css'), `/*${'x'.repeat(400 * 1024)}*/`);
    write(path.join(assets, 'big.png'), big);
    const done = run(where, packArgs(where));
    assert.ok(red(done));
    assert.equal(done.out, 'Import fewer or smaller sheets: with their imports and pictures, '
      + 'the sheets of the page pass 1 MiB (1,048,576 bytes): start.html line 4, '
      + '"{{checkout}}/assets/app.css".\nPacked nothing: 1 finding.\n', name);
  }
});

test('a page that names one picture 4 times reads it once and stops at the limit', () => {
  const page = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Start</title>'
    + '</head><body><span data-to="detail">Open</span>\n'
    + '<img src="{{checkout}}/assets/big.png" alt="Big">\n'.repeat(4) + '</body></html>';
  const where = fixture('page-bytes', { 'start.html': page, 'detail.html': DETAIL });
  const big = path.join(where.checkout, 'assets', 'big.png');
  write(big, Buffer.concat([PNG, Buffer.alloc(300 * 1024)]));
  const open = fs.openSync;
  let reads = 0;
  fs.openSync = (file, ...rest) => {
    if (file === big) reads += 1;
    return open(file, ...rest);
  };
  let done;
  try {
    done = run(where, packArgs(where));
  } finally {
    fs.openSync = open;
  }
  assert.ok(red(done));
  // Each use adds about 400 KB of base64, so the third passes 1 MiB.
  assert.equal(done.out, 'Use fewer or smaller pictures: with its sheets, the pictures and fonts '
    + 'of the page pass 1 MiB (1,048,576 bytes): start.html line 4, '
    + '"{{checkout}}/assets/big.png".\nPacked nothing: 1 finding.\n');
  assert.equal(reads, 1);
});

test('an at-keyword in a selector drops the whole style rule', () => {
  const where = fixture('sheet-at-selector', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'), ['.d{color:#444}',
    '.a @import "base.css"; .c{color:rgb(9,9,9)}', '.a @namespace x; .c{color:rgb(9,9,9)}',
    '.x{.a @import "base.css"; .c{color:red}}', '.e{color:#555}'].join('\n'));
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out + done.err);
  // Outside every block a browser drops each of the first two rules whole; inside .x, the ;
  // ends the rule with the @import.
  assert.deepEqual(done.err.split('\n').filter(Boolean), [
    'Dropped: .a @import "base.css"; .c{color:rgb(9,9,9)} in assets/app.css',
    'Dropped: .a @namespace x; .c{color:rgb(9,9,9)} in assets/app.css',
    'Dropped: .a @import "base.css"; in assets/app.css']);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.ok(start.includes('<style data-sheet="assets/app.css">.d{color:#444}\n'
    + '.x{ .c{color:red}}\n.e{color:#555}</style>'), start);
});

test('in an at-rule block with no style rule around it, a ; ends no style rule', () => {
  const where = fixture('sheet-at-block', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'), [
    '@media all{.a @import "b.css"; .c{color:rgb(9,9,9)}}',
    '@supports (color:red){.a @namespace x; .c{color:rgb(9,9,9)}}',
    '@layer l{.a @import "b.css"; .c{color:rgb(9,9,9)}}',
    '.p{@media all{.a @import "b.css"; .c{color:rgb(9,9,9)}}}'].join('\n'));
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out + done.err);
  // In .p, the @media block is a list of declarations and nested rules, where a ; ends the
  // rule with the @import, as in Chrome.
  assert.deepEqual(done.err.split('\n').filter(Boolean), [
    'Dropped: .a @import "b.css"; .c{color:rgb(9,9,9)} in assets/app.css',
    'Dropped: .a @namespace x; .c{color:rgb(9,9,9)} in assets/app.css',
    'Dropped: .a @import "b.css"; .c{color:rgb(9,9,9)} in assets/app.css',
    'Dropped: .a @import "b.css"; in assets/app.css']);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.ok(start.includes('<style data-sheet="assets/app.css">@media all{}\n'
    + '@supports (color:red){}\n@layer l{}\n.p{@media all{ .c{color:rgb(9,9,9)}}}</style>'),
  start);
});

test('in an at-rule block of declarations, a ; ends a dropped declaration', () => {
  const where = fixture('sheet-at-declarations', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'), [
    '@page{behavior:x;margin:0}',
    "@property --x{syntax:'<color>';behavior:y;inherits:false;initial-value:rgb(9,9,9)}",
    '@font-face{font-family:F;behavior:z;font-display:swap}',
    '@media all{@page{behavior:x;margin:0}}', '.c{color:var(--x)}'].join('\n'));
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out + done.err);
  assert.deepEqual(done.err.split('\n').filter(Boolean), ['x', 'y', 'z', 'x']
    .map((v) => `Dropped: behavior:${v}; in assets/app.css`));
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.ok(start.includes('<style data-sheet="assets/app.css">@page{margin:0}\n'
    + "@property --x{syntax:'<color>';inherits:false;initial-value:rgb(9,9,9)}\n"
    + '@font-face{font-family:F;font-display:swap}\n@media all{@page{margin:0}}\n'
    + '.c{color:var(--x)}</style>'), start);
});

test('a picture refused for its type adds nothing to the bytes of the page', () => {
  const page = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Start</title>'
    + '</head><body><span data-to="detail">Open</span>\n'
    + '<img src="{{checkout}}/assets/fake.png" alt="Fake">\n'
    + '<img src="{{checkout}}/assets/big.png" alt="Big">\n'.repeat(2) + '</body></html>';
  const where = fixture('page-refused-bytes', { 'start.html': page, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'fake.png'), Buffer.alloc(700 * 1024, 'x'));
  write(path.join(where.checkout, 'assets', 'big.png'),
    Buffer.concat([PNG, Buffer.alloc(300 * 1024)]));
  const done = run(where, packArgs(where));
  // Charged, fake.png would take the two uses of big.png past 1 MiB.
  assert.ok(red(done));
  assert.equal(done.out, 'Fix src of <img>, the file is no PNG, JPEG, GIF or WebP picture: '
    + 'start.html line 2, "{{checkout}}/assets/fake.png".\nPacked nothing: 1 finding.\n');
});

test('a loaded sheet drops an @import after a } or ; outside every rule', () => {
  for (const [name, css] of [['brace', '} @import "b1.css";'], ['semi', '; @import "b1.css";']]) {
    const where = fixture(`sheet-import-${name}`, { 'start.html': START, 'detail.html': DETAIL });
    write(path.join(where.checkout, 'assets', 'app.css'), css);
    write(path.join(where.checkout, 'assets', 'b1.css'), '.b1{color:#111}');
    const done = run(where, packArgs(where));
    assert.equal(done.status, 0, done.out + done.err);
    assert.equal(done.err, 'Dropped: @import "b1.css"; in assets/app.css\n');
    const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
    assert.doesNotMatch(start, /b1/);
  }
});

test('a loaded sheet drops a declaration whose url() holds more than one address', () => {
  const where = fixture('sheet-two-strings', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'),
    '.a{color:red;background:url( "a" "b")}.after{color:green}\n.b{background:src("a" (b);)}');
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out);
  assert.deepEqual(done.err.split('\n').filter(Boolean), [
    'Dropped: background:url( "a" "b") in assets/app.css',
    'Dropped: background:src("a" (b);) in assets/app.css']);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.ok(start.includes('.a{color:red;}.after{color:green}\n.b{}</style>'), start);
});

test('a loaded sheet keeps the function name of each address it rewrites', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const where = fixture('sheet-names', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'), [
    `.c{color:red;background:-webkit-url(" ${png}")}`,
    '.d{background:-WEBKIT-URL("logo.png")}',
    `.e{background:URL(" ${png}")}`,
    '.f{background:src("logo.png")}',
    '.g{background:SRC("https://example.com/x.png")}',
  ].join('\n'));
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out);
  assert.deepEqual(done.err.split('\n').filter(Boolean),
    ['Dropped: https://example.com/x.png in assets/app.css']);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const logo = `data:image/png;base64,${PNG.toString('base64')}`;
  assert.ok(start.includes([`.c{color:red;background:-webkit-url("${png}")}`,
    `.d{background:-WEBKIT-URL("${logo}")}`, `.e{background:URL(${png})}`,
    `.f{background:src("${logo}")}`,
    `.g{background:SRC("${gif}")}`].join('\n')), start);
});

test('the page\'s own CSS keeps the function name of a checkout address', () => {
  const style = ['.a{background:-webkit-url("{{checkout}}/assets/logo.png")}',
    ".b{background:src('{{checkout}}/assets/logo.png')}",
    '.c{background:URL({{checkout}}/assets/logo.png)}'].join('');
  const page = START.replace('</head>', `<style>${style}</style></head>`);
  const where = fixture('own-names', { 'start.html': page, 'detail.html': DETAIL });
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out);
  const uri = `data:image/png;base64,${PNG.toString('base64')}`;
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.ok(start.includes(`.a{background:-webkit-url("${uri}")}.b{background:src("${uri}")}`
    + `.c{background:URL(${uri})}`), start);
});

test('output shows a mark that reorders or breaks a line as a space', () => {
  const marks = '\u202E\u2028\u200F\u2066\u061C';
  const css = `.a{background:url(https://x.test/${marks}y)}`;
  const [line] = check(pageOf('head', `<style>${css}</style>`));
  assert.equal(line, 'Use only a data: picture or {{checkout}}/<path> in CSS: start.html line 1, '
    + '"https://x.test/     y".');
  const where = fixture('sheet-marks', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'), css);
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out);
  assert.deepEqual(done.err.split('\n').filter(Boolean),
    ['Dropped: https://x.test/     y in assets/app.css']);
  const pages = { 'start.html': START, 'detail.html': DETAIL };
  pages[`old${marks}.html`] = '<!-- dropped -->\n';
  const named = fixture('dropped-marks', pages);
  const result = run(named, packArgs(named));
  assert.equal(result.status, 0, result.out);
  assert.ok(result.err.split('\n').includes('Dropped: old     .html'), result.err);
});

test('a page name with a line break, an ESC or a mark is written on one line', () => {
  const bad = 'x\u202E\u2066\nINJECTED\u001b[31m';
  const lines = (text) => text.split('\n').filter(Boolean);
  const clean = (text) => assert.ok(!/[\u001b\u202E\u2066]/.test(text) && !/^INJECTED/m.test(text),
    JSON.stringify(text));
  // A page marked as dropped.
  const dropped = fixture('name-dropped', { 'start.html': START, 'detail.html': DETAIL,
    [`${bad}.html`]: '<!-- dropped -->\n' });
  const one = run(dropped, packArgs(dropped));
  clean(one.err);
  assert.ok(lines(one.err).includes('Dropped: x   INJECTED [31m.html'), one.err);
  // A page whose name the pack refuses.
  const refused = fixture('name-refused', { 'start.html': START, 'detail.html': DETAIL,
    [`${bad}.html`]: DETAIL });
  const two = run(refused, packArgs(refused));
  assert.ok(red(two), two.out);
  clean(two.out);
  assert.deepEqual(lines(two.out), ['Name each page with at most 32 lower-case letters, digits '
    + 'and hyphens: x   INJECTED [31m.html', 'Packed nothing: 1 finding.']);
  // A link in a version that --check reads.
  const where = fixture('name-link', { 'start.html': START, 'detail.html': DETAIL });
  assert.equal(run(where, packArgs(where)).status, 0);
  fs.symlinkSync(path.join(where.draft, 'start.html'), path.join(where.draft, `${bad}.html`));
  const three = run(where, [`--check=${where.draft}`]);
  assert.ok(red(three), three.out);
  clean(three.out + three.err);
  assert.match(three.out, new RegExp('^Write the version in .* anew with the pack: '
    + 'x {3}INJECTED \\[31m\\.html is a link\\.\\nChecked nothing: 1 finding\\.\\n$'));
});

test('a CSS string with no closing quote at the end of the CSS is refused', () => {
  const close = 'Close the CSS string with its quote: start.html line 1, ';
  assert.deepEqual(check(pageOf('head', '<style>a{font-family:"Element(\\</style>')),
    [`${close}""Element(\\".`]);
  assert.deepEqual(check(pageOf('head', '<style>a{content:"x</style>')), [`${close}""x".`]);
  assert.deepEqual(check(pageOf('body', '<p style="font-family:\'Element(">x</p>')),
    [`${close}"'Element(".`]);
});

test('expression( and attr( are refused in CSS, also inside a string', () => {
  for (const [css, fn] of [['.a{content:"attr(x)"}', 'attr'],
    ['.a{content:"expression("}', 'expression'], [".a{content:'ATTR (x)'}", 'attr'],
    ['.a{content:"\\65 xpression("}', 'expression']]) {
    assert.match(check(pageOf('head', `<style>${css}</style>`)).join('\n'),
      new RegExp(`^Rewrite the CSS string without ${fn}\\(, counted with spaces removed: `), css);
  }
  assert.deepEqual(check(pageOf('head', '<style>.a{content:"element("}</style>')), []);
});

test('a loaded sheet drops a string that the text search refuses; a page fails', () => {
  const css = '.q::after{content:"Seat tr(ow)"}.r{content:"data: text";color:red}'
    + '.s{content:"Row 3"}';
  assert.deepEqual(check(pageOf('head', `<style>${css}</style>`)), [
    'Rewrite the CSS string without attr(, counted with spaces removed: start.html line 1, '
      + '"Seat tr(ow)".',
    'Rewrite the CSS string without data:text, counted with spaces removed: start.html line 1, '
      + '"data: text".']);
  assert.equal(check(pageOf('body', '<p style="content:\'expression (x)\'">x</p>')).length, 1);
  const where = fixture('sheet-string', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'), css);
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out);
  assert.deepEqual(done.err.split('\n').filter(Boolean), [
    'Dropped: content:"Seat tr(ow)" in assets/app.css',
    'Dropped: content:"data: text"; in assets/app.css']);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.match(start, /\.q::after\{\}\.r\{color:red\}\.s\{content:"Row 3"\}/);
});

test('a refused address in a quoted url() gives one finding, and a sheet drops it', () => {
  const css = '.a{background:url("data:text/html,x")}.b{background:url(\'javascript:x\')}';
  assert.deepEqual(check(pageOf('head', `<style>${css}</style>`)), [
    'Use only a data: picture or {{checkout}}/<path> in CSS: start.html line 1, '
      + '"data:text/html,x".',
    'Use only a data: picture or {{checkout}}/<path> in CSS: start.html line 1, '
      + '"javascript:x".']);
  const where = fixture('sheet-quoted-url', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'), css);
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out);
  assert.deepEqual(done.err.split('\n').filter(Boolean), ['Dropped: data:text/html,x in '
    + 'assets/app.css', 'Dropped: javascript:x in assets/app.css']);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.doesNotMatch(start, /data:text|javascript:/);
});

test('a page has at most 10,000 start tags, the 5 tags around the snippet included', () => {
  assert.equal((template.match(/<[A-Za-z]/g) || []).length, 5);
  const TAGS = 'Write at most 10,000 tags; each < before a letter counts, and the pack adds one '
    + 'per data-to: start.html line 1.';
  assert.deepEqual(check(pageOf('body', '<i></i>'.repeat(9995))), []);
  assert.deepEqual(check(pageOf('body', '<i></i>'.repeat(9996))), [TAGS]);
  // A < before a letter in text or a comment counts too; </ does not.
  assert.deepEqual(check(pageOf('body', `<!--${'<x>'.repeat(9996)}-->`)), [TAGS]);
  assert.deepEqual(check(pageOf('body', `<!--${'<x></x>'.repeat(9995)}-->`)), []);
});

test('a tag has at most 256 attributes, also a tag that the tokenizer reads in text', () => {
  const p = (n) => '<p ' + Array.from({ length: n }, (_, k) => `data-a${k + 1}="x"`).join(' ')
    + '>x</p>';
  const ATTRS = 'Write at most 256 attributes on one tag; each < or </ before a letter starts a '
    + 'tag: start.html line 1.';
  assert.deepEqual(check(pageOf('body', p(256))), []);
  assert.deepEqual(check(pageOf('body', p(257))), [ATTRS]);
  const words = (n) => Array.from({ length: n }, (_, k) => `w${k}`).join(' ');
  assert.deepEqual(check(pageOf('head', `<style>/*<x ${words(257)}*/</style>`)), [ATTRS]);
  // In "<x w0 … w253*/</style>", the tokenizer also starts the attribute names < and style, so
  // 254 words make 256 attributes.
  assert.deepEqual(check(pageOf('head', `<style>/*<x ${words(254)}*/</style>`)), []);
  assert.deepEqual(check(pageOf('head', `<style>/*<x ${words(255)}*/</style>`)), [ATTRS]);
  // A quoted > ends no tag, and an end tag counts as a tag.
  assert.deepEqual(check(pageOf('body', `<p title="${'>'.repeat(3)} ${words(300)}">x</p>`)), []);
  assert.deepEqual(check(pageOf('body', `<p>x</p ${words(257)}>`)).slice(0, 1), [ATTRS]);
});

test('the pack counts the tags of the page that it writes, with a link per data-to', () => {
  const tagsOf = (text) => (text.match(/<[A-Za-z]/g) || []).length;
  const pageWith = (links, total) => {
    const marked = '<span data-to="detail">Open</span>'.repeat(links);
    const page = START.replace('<div class="logo"></div>', marked);
    return page.replace('</body>', '<i></i>'.repeat(total - tagsOf(page)) + '</body>');
  };
  // START has 2 data-to elements, one of them a <span>. With 98 more spans, the source has
  // 9,950 tags, and over 10,000 after the pack puts an <a> around each span.
  const source = pageWith(98, 9950);
  assert.equal(tagsOf(source), 9950);
  const where = fixture('many-links', { 'start.html': source, 'detail.html': DETAIL });
  const done = run(where, packArgs(where));
  assert.ok(red(done), done.out + done.err);
  assert.deepEqual(done.out.split('\n').filter(Boolean), ['Write at most 10,000 tags; each < '
    + 'before a letter counts, and the pack adds one per data-to: start.html line 9.',
  'Packed nothing: 1 finding.']);
  // 6,000 tags with 5,000 data-to elements fail too.
  const more = fixture('more-links', { 'start.html': pageWith(5000, 6000), 'detail.html': DETAIL });
  const refused = run(more, packArgs(more));
  assert.ok(red(refused), refused.out + refused.err);
  assert.match(refused.out, /^Write at most 10,000 tags;/m);
});

test('stroke-dasharray is refused as an SVG attribute and as a CSS property', () => {
  assert.deepEqual(check(pageOf('body', '<svg><circle r="10" stroke-dasharray="2"/></svg>')),
    ['Remove the attribute stroke-dasharray from <circle>: start.html line 1, "2".']);
  for (const css of ['circle{stroke-dasharray:2}', 'circle{fill:red;STROKE-DASHARRAY : 2}']) {
    assert.deepEqual(check(pageOf('head', `<style>${css}</style>`)).length, 1, css);
  }
  assert.equal(check(pageOf('body', '<svg><circle r="1" style="stroke-dasharray:2"/></svg>'))
    .length, 1);
  assert.deepEqual(check(pageOf('body',
    '<svg><circle r="10" stroke-dashoffset="2" style="stroke-dashoffset:1"/></svg>')), []);
  assert.deepEqual(check(pageOf('head', '<style>.a{border:1px dashed #333}</style>')), []);
  const where = fixture('sheet-dash', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'), '.c{stroke-dasharray:2;color:red}');
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out);
  assert.deepEqual(done.err.split('\n').filter(Boolean),
    ['Dropped: stroke-dasharray:2; in assets/app.css']);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.match(start, /\.c\{color:red\}/);
});

test('behavior counts only as a property name, in a page and in a loaded sheet', () => {
  const classes = '.behavior{color:red}.behavior:hover{color:blue}';
  assert.deepEqual(check(pageOf('head', `<style>${classes}</style>`)), []);
  assert.deepEqual(check(pageOf('body', '<p style="color:red">x</p>')), []);
  for (const css of ['.a{behavior:url(x.htc)}', '.a{color:red; -ms-behavior : url(x)}',
    '.a{/* x */-moz-binding:url(x)}']) {
    assert.notDeepEqual(check(pageOf('head', `<style>${css}</style>`)), [], css);
  }
  assert.notDeepEqual(check(pageOf('body', '<p style="behavior:url(x)">x</p>')), []);
  for (const css of ['.a{.b{color:red}behavior:none}', '.a{.b{color:red} -moz-binding:none}']) {
    assert.match(pack.cssRefusals(css, 'sheet').map((r) => r[1]).join('\n'),
      /^Remove (behavior|-moz-binding) from the CSS$/m, css);
    assert.notDeepEqual(check(pageOf('head', `<style>${css}</style>`)), [], css);
  }
  const where = fixture('sheet-behavior', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'), `${classes}\n.c{behavior:url(x)}`);
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out);
  assert.deepEqual(done.err.split('\n').filter(Boolean),
    ['Dropped: behavior:url(x) in assets/app.css']);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.match(start, /\.behavior\{color:red\}\.behavior:hover\{color:blue\}\n\.c\{\}/);
});

test('all <use> elements of a page copy at most 100,000 elements, targets included', () => {
  const svg = (paths) => '<svg><defs><g id="a">' + '<path d="M0 0"/>'.repeat(paths)
    + '</g></defs>' + '<use href="#a"/>'.repeat(1000) + '</svg>';
  assert.deepEqual(check(pageOf('body', svg(99))), []);
  assert.deepEqual(check(pageOf('body', svg(100))), ['Draw the page with fewer <use> elements: '
    + 'they copy over 100,000 elements, each target with the elements in it: start.html line 1.']);
});

test('all <use> elements of a page copy at most 1,048,576 characters, targets included', () => {
  const svg = (xs) => `<svg><defs><text id="a">${'x'.repeat(xs)}</text></defs>`
    + '<use href="#a"/>'.repeat(1000) + '</svg>';
  assert.deepEqual(check(pageOf('body', svg(1047))), []);
  assert.deepEqual(check(pageOf('body', svg(1048))), ['Draw the page with fewer <use> elements: '
    + 'they copy over 1,048,576 characters of attribute values and text, each target with the '
    + 'elements in it: start.html line 1.']);
  // A decoded reference counts as one character; &#x1F600; is one code point of two units.
  const refs = (ref, n) => `<svg><defs><text id="a">${ref.repeat(n)}</text></defs>`
    + '<use href="#a"/>'.repeat(1000) + '</svg>';
  assert.deepEqual(check(pageOf('body', refs('&#x1F600;', 1047))), []);
  assert.deepEqual(check(pageOf('body', refs('&amp;', 1047))), []);
  assert.equal(check(pageOf('body', refs('&#x1F600;', 1048))).length, 1);
});

test('a <stop> contains no element', () => {
  assert.deepEqual(check(pageOf('body', '<svg><defs><linearGradient id="g"><stop offset="0"><rect '
    + 'width="1" height="1"/></stop></linearGradient></defs></svg>')),
  ['Put no element in <stop>: start.html line 1.']);
});

test('srcset is split as a browser splits it, with commas inside a data: URI', () => {
  const urls = pack.srcsetUrls('data:image/png;base64,AA== 1x,data:image/gif;base64,BB 2x, c.png,');
  assert.deepEqual(urls.map((u) => u.url),
    ['data:image/png;base64,AA==', 'data:image/gif;base64,BB', 'c.png']);
});

// ---- screens.json -------------------------------------------------------------------------

// screensWith returns the findings of version() with screens.json changed by change.
function screensWith(change) {
  const files = version();
  const value = JSON.parse(files.get('screens.json'));
  const changed = change(value) ?? value;
  const text = typeof changed === 'string' ? changed : JSON.stringify(changed);
  files.set('screens.json', Buffer.from(text));
  return pack.checkVersion(files);
}

test('screens.json passes only with the shape of contract.md', () => {
  const refused = {
    'an extra key': (v) => { v.extra = 1; },
    'no start': (v) => { delete v.start; },
    'a start that is no screen': (v) => { v.start = 'gone'; },
    'no screens': (v) => { v.screens = []; },
    'ten screens': (v) => {
      for (let i = 0; i < 8; i += 1) {
        v.screens.push({ ...v.screens[1], id: `s${i}`, file: `s${i}.html` });
      }
    },
    'an id in capitals': (v) => { v.screens[1].id = 'Next'; v.screens[1].file = 'Next.html'; },
    'an id of 33 characters': (v) => { v.screens[1].id = 'n'.repeat(33); },
    'an id twice': (v) => { v.screens[1].id = 'start'; },
    'a screen with an extra key': (v) => { v.screens[0].image = 'start.png'; },
    'a screen with no criteria': (v) => { delete v.screens[0].criteria; },
    'an empty title': (v) => { v.screens[0].title = ''; },
    'a title of 201 characters': (v) => { v.screens[0].title = 't'.repeat(201); },
    'a title with a tab': (v) => { v.screens[0].title = 'a\tb'; },
    'a title with a line feed': (v) => { v.screens[0].title = 'a\nb'; },
    'a title that is no string': (v) => { v.screens[0].title = 1; },
    'a file that is not <id>.html': (v) => { v.screens[0].file = 'other.html'; },
    'a criterion that is not ac-N': (v) => { v.screens[0].criteria = ['ac-0']; },
    'a criterion of five digits': (v) => { v.screens[0].criteria = ['ac-10000']; },
    'a criterion twice': (v) => { v.screens[0].criteria = ['ac-1', 'ac-1']; },
    '51 criteria': (v) => {
      v.screens[0].criteria = Array.from({ length: 51 }, (_, i) => `ac-${i + 1}`);
    },
    '101 links': (v) => {
      v.screens[0].links = Array.from({ length: 101 }, () => ({ to: 'next', label: 'Next' }));
    },
    'a link to no screen': (v) => { v.screens[0].links.push({ to: 'gone', label: 'Gone' }); },
    'a link with an extra key': (v) => { v.screens[0].links[0].x = 0.1; },
    'an empty label': (v) => { v.screens[0].links[0].label = ''; },
    'a label of 201 characters': (v) => { v.screens[0].links[0].label = 'l'.repeat(201); },
    'a label with a control character': (v) => {
      v.screens[0].links[0].label = `a${String.fromCharCode(0x1B)}`;
    },
    'a key twice': (v) => JSON.stringify(v)
      .replace('"start":"start"', '"start":"next","start":"start"'),
    'more than 64 KiB': (v) => `${JSON.stringify(v)}${' '.repeat(64 * 1024)}`,
    'links that differ from the page': (v) => {
      v.screens[0].links = [{ to: 'start', label: 'Self' }];
    },
  };
  assert.deepEqual(screensWith(() => {}), []);
  for (const [name, change] of Object.entries(refused)) {
    assert.ok(screensWith(change).length > 0, name);
  }
  assert.deepEqual(screensWith((v) => { v.screens[0].criteria = ['ac-1', 'ac-9999']; }), []);
  const again = { to: 'next', label: 'Again' };
  assert.deepEqual(screensWith((v) => { v.screens[0].links.push(again); }), []);
});

test('a label with a lone surrogate is refused, and one with an emoji is allowed', () => {
  const withLabel = (label) => {
    const files = version();
    const text = files.get('screens.json').toString().replace('"Next"', label);
    files.set('screens.json', Buffer.from(text));
    return pack.checkVersion(files);
  };
  assert.deepEqual(withLabel('"Next \\ud83d\\ude00"'), []);
  assert.match(withLabel('"Next \\ud800"').join('\n'), /Set each label of screen start/);
  assert.match(withLabel('"\\ude00 Next"').join('\n'), /Set each label of screen start/);
});

test('every screen must be reachable from start through links', () => {
  const files = version();
  const value = JSON.parse(files.get('screens.json'));
  value.start = 'next';
  value.screens[1].links = [];
  files.set('screens.json', Buffer.from(JSON.stringify(value)));
  const next = files.get('next.html').toString().replace(/<a [^>]*>Next<\/a>/, '');
  files.set('next.html', Buffer.from(next));
  assert.match(pack.checkVersion(files).join('\n'), /Add a data-to link to screen start/);
});

test('the version has only screens.json and its pages, at most 10 files and 10 MiB', () => {
  const extra = version();
  extra.set('start.png', Buffer.from('x'));
  assert.match(pack.checkVersion(extra).join('\n'), /as a screen in screens\.json: start\.png/);
  const missing = version();
  missing.delete('next.html');
  assert.match(pack.checkVersion(missing).join('\n'), /Add the page of screen next/);
  const none = version();
  none.delete('screens.json');
  assert.match(pack.checkVersion(none).join('\n'), /Add screens\.json/);
  const many = version();
  for (let i = 0; i < 8; i += 1) many.set(`x${i}.bin`, Buffer.alloc(1));
  // Past 10 files, the check names only the number of files.
  assert.deepEqual(pack.checkVersion(many),
    ['Keep at most 10 files in the version: the version folder, "11 files".']);
  const big = version();
  for (let i = 0; i < 7; i += 1) big.set(`x${i}.bin`, Buffer.alloc(1536 * 1024));
  assert.match(pack.checkVersion(big).join('\n'),
    /Cut the version to 10 MiB \(10,485,760 bytes\)/);
});

// ---- Pack, unpack and check -----------------------------------------------------------------

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.from('png'),
]);
const WOFF2 = Buffer.from('wOF2font');

// fixture writes a checkout and an artifact folder with pages, and returns their paths.
function fixture(name, pages) {
  const root = path.join(tmp, name);
  const checkout = path.join(root, 'checkout');
  const artifacts = path.join(root, 'artifacts');
  write(path.join(checkout, 'assets', 'logo.png'), PNG);
  write(path.join(checkout, 'assets', 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  write(path.join(checkout, 'assets', 'f.woff2'), WOFF2);
  write(path.join(checkout, 'assets', 'base.css'), '.base{color:#123}\n');
  write(path.join(checkout, 'assets', 'app.css'), [
    '@import "base.css";',
    '@import url(https://fonts.example.com/css?family=x);',
    '@font-face{font-family:F;src:url(f.woff2) format("woff2"),'
      + 'url(https://cdn.example.com/f.woff)}',
    '.logo{background:url("logo.png") no-repeat}',
    '.icon{background:url(icon.svg)}',
    '',
  ].join('\n'));
  write(path.join(checkout, '.env'), 'SECRET=1');
  fs.mkdirSync(path.join(checkout, '.git'));
  write(path.join(root, 'outside.png'), PNG);
  for (const [file, text] of Object.entries(pages)) {
    write(path.join(artifacts, 'mockup-pages', file), text);
  }
  return {
    checkout, artifacts, pages: path.join(artifacts, 'mockup-pages'),
    draft: path.join(artifacts, 'mockup-draft'),
  };
}

// red reports whether a call ended with findings: exit 0, and a last line that counts 1 finding
// or more, such as `Packed nothing: 2 findings.`.
const red = (result) => result.status === 0 && /[:,] [1-9][0-9]* findings?\.\n$/.test(result.out);

function run(where, argv) {
  const text = { out: '', err: '' };
  const status = pack.main(argv, {
    artifacts: where.artifacts, cwd: where.checkout, home: where.home,
    stdout: { write: (chunk) => { text.out += chunk; } },
    stderr: { write: (chunk) => { text.err += chunk; } },
  });
  return { status, ...text };
}

const packArgs = (where, start = 'start') => [
  `--pages=${where.pages}`, `--out=${where.draft}`, `--start=${start}`,
];
const namesOf = (dir) => fs.readdirSync(dir).sort();
const bytesOf = (dir) => namesOf(dir).map((name) => fs.readFileSync(path.join(dir, name)));

const START = `<!doctype html>
<html lang="en" data-criteria="ac-1 ac-3">
<head><meta charset="utf-8"><title>Order
  list</title><link rel="stylesheet" href="{{checkout}}/assets/app.css"></head>
<body>
<nav><a data-to="detail" class="link">Open order 1</a></nav>
<button type="button" data-to="detail" aria-label="Open the first order">Open</button>
<div class="logo"></div>
</body>
</html>
`;
const DETAIL = `<!doctype html>
<html lang="en" data-criteria="ac-2">
<head><meta charset="utf-8"><title>Order 1</title></head>
<body><p><span data-to="start">Back to the list</span></p></body>
</html>
`;
const IMAGES = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Pictures</title>
<style>.a{background:url({{checkout}}/assets/logo.png)}</style></head>
<body><img src="{{checkout}}/assets/logo.png" alt="Logo">
<img srcset="{{checkout}}/assets/logo.png 1x, {{checkout}}/assets/logo.png 2x" alt="Logo">
<svg width="1" height="1"><image href="{{checkout}}/assets/logo.png" width="1" height="1"/></svg>
<div style="background:url({{checkout}}/assets/logo.png)" data-to="start">Back</div></body>
</html>
`;

const THREE = { 'start.html': START, 'detail.html': DETAIL, 'images.html': IMAGES };

test('the script is executable, because the allow rule starts with its path', () => {
  fs.accessSync(script, fs.constants.X_OK);
});

test('the pack writes one self-contained page per screen and screens.json', () => {
  const where = fixture('pack', THREE);
  write(path.join(where.draft, 'old.png'), 'x');
  write(path.join(where.draft, 'old.html'), 'x');
  const done = run(where, packArgs(where, 'images'));
  assert.equal(done.status, 0, done.out + done.err);
  assert.match(done.out, /mockup-draft: 3 screens, \d+ bytes\n$/);
  const names = ['detail.html', 'images.html', 'screens.json', 'start.html'];
  assert.deepEqual(namesOf(where.draft), names);
  assert.deepEqual(done.err.split('\n').filter(Boolean), [
    'Dropped: https://fonts.example.com/css?family=x in assets/app.css',
    'Dropped: https://cdn.example.com/f.woff in assets/app.css',
    'Dropped: icon.svg in assets/app.css',
  ]);
  const screens = JSON.parse(fs.readFileSync(path.join(where.draft, 'screens.json'), 'utf8'));
  assert.deepEqual(screens, {
    start: 'images',
    screens: [
      {
        id: 'detail', title: 'Order 1', file: 'detail.html', criteria: ['ac-2'],
        links: [{ to: 'start', label: 'Back to the list' }],
      },
      {
        id: 'images', title: 'Pictures', file: 'images.html', criteria: [],
        links: [{ to: 'start', label: 'Back' }],
      },
      {
        id: 'start', title: 'Order list', file: 'start.html', criteria: ['ac-1', 'ac-3'],
        links: [
          { to: 'detail', label: 'Open order 1' }, { to: 'detail', label: 'Open the first order' },
        ],
      },
    ],
  });
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.match(start, /<a href="detail\.html" data-to="detail" class="link">Open order 1<\/a>/);
  assert.match(start,
    /<a href="detail\.html" style="display:contents;color:inherit;text-decoration:inherit">/);
  assert.match(start, /text-decoration:inherit"><button type="button" data-to="detail"/);
  assert.match(start, /<style data-sheet="assets\/app\.css">\.base\{color:#123\}/);
  assert.match(start, new RegExp('src:url\\(data:font/woff2;base64,d09GMmZvbnQ=\\) '
    + 'format\\("woff2"\\),url\\(data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAA'
    + 'LAAAAAABAAEAAAIBRAA7\\)'));
  assert.match(start, /\.logo\{background:url\(data:image\/png;base64,/);
  assert.doesNotMatch(start, /\{\{checkout\}\}|https:|<link/);
  const images = fs.readFileSync(path.join(where.draft, 'images.html'), 'utf8');
  assert.doesNotMatch(images, /\{\{checkout\}\}/);
  assert.equal(images.match(/data:image\/png;base64,/g).length, 6);
  const checked = run(where, [`--check=${where.draft}`]);
  assert.equal(checked.status, 0, checked.out);
  assert.match(checked.out, /^Checked .*: 4 files, 0 findings\.\n$/);
});

test('the same pages pack to the same bytes', () => {
  const where = fixture('same', { 'start.html': START, 'detail.html': DETAIL });
  const bytes = () => {
    assert.equal(run(where, packArgs(where)).status, 0);
    return bytesOf(where.draft);
  };
  assert.deepEqual(bytes(), bytes());
});

test('unpack writes the pages back with the links removed and data-to kept', () => {
  const where = fixture('unpack', THREE);
  assert.equal(run(where, packArgs(where, 'images')).status, 0);
  const v1 = path.join(where.artifacts, 'mockup', 'main', 'v1');
  fs.mkdirSync(v1, { recursive: true });
  for (const name of namesOf(where.draft)) {
    fs.copyFileSync(path.join(where.draft, name), path.join(v1, name));
  }
  const pages = path.join(where.artifacts, 'again', 'mockup-pages');
  const done = run(where, [`--unpack=${v1}`, `--pages=${pages}`]);
  assert.equal(done.status, 0, done.err);
  assert.equal(done.out, `${pages}: 3 pages\n`);
  assert.equal(fs.readFileSync(path.join(pages, 'start.html'), 'utf8'), START);
  assert.equal(fs.readFileSync(path.join(pages, 'detail.html'), 'utf8'), DETAIL);
  const images = fs.readFileSync(path.join(pages, 'images.html'), 'utf8');
  assert.match(images,
    /<div style="background:url\(data:image\/png;base64,[^"]*\)" data-to="start">Back<\/div>/);
  assert.doesNotMatch(images, /href="start\.html"/);
  // Pages that are there already are an answer, not a failure: exit 0 and the line first.
  const twice = run(where, [`--unpack=${v1}`, `--pages=${where.pages}`]);
  assert.equal(twice.status, 0, twice.out);
  assert.deepEqual(twice.out.split('\n'), ['The pages are already unpacked.',
    `Unpacked nothing: change the pages in ${fs.realpathSync(where.pages)}.`, '']);
  assert.equal(fs.readFileSync(path.join(where.pages, 'start.html'), 'utf8'), START);
  // The unpacked pages pack again to the same version.
  const before = bytesOf(where.draft);
  const again = { ...where, pages };
  assert.equal(run(again, packArgs(again, 'images')).status, 0);
  assert.deepEqual(bytesOf(where.draft), before);
});

test('unpack states what to do when the version is missing or unusable, and writes no page', () => {
  const where = fixture('unpack-bad', { 'start.html': DETAIL });
  const pages = path.join(where.artifacts, 'out', 'mockup-pages');
  const v9 = path.join(where.artifacts, 'mockup', 'main', 'v9');
  const missing = run(where, [`--unpack=${v9}`, `--pages=${pages}`]);
  assert.ok(red(missing));
  assert.match(missing.out, /^Write each page anew, with no --unpack: .* does not exist/);
  assert.match(missing.out, /\nUnpacked nothing: 1 finding\.\n$/);
  const v1 = path.join(where.artifacts, 'mockup', 'main', 'v1');
  const unusable = ['{"screens": [', '{"screens": [{"id": "../x"}]}',
    '{"screens": [{"id": "a"}, {"id": "a"}]}', '{"screens": [{"id": "a"}]}'];
  for (const text of unusable) {
    write(path.join(v1, 'screens.json'), text);
    const { status, out } = run(where, [`--unpack=${v1}`, `--pages=${pages}`]);
    assert.equal(status, 0, text);
    assert.match(out, /^Write each page anew, with no --unpack:/, text);
    assert.deepEqual(fs.readdirSync(pages), [], text);
  }
});

// refusalOf packs the page start.html with the snippet in its body and returns the findings.
function refusalOf(name, body, extra = {}) {
  const page = '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    + '<title>Start</title></head>'
    + `<body>${body}</body></html>`;
  const where = fixture(name, { 'start.html': page, ...extra });
  write(path.join(where.draft, 'screens.json'), '{}');
  const result = run(where, packArgs(where));
  assert.ok(red(result), `${body}\n${result.out}${result.err}`);
  assert.deepEqual(fs.readdirSync(where.draft), [], body);
  assert.match(result.out, /Packed nothing: (1 finding|\d+ findings)\.\n$/);
  return result.out;
}

test('the pack refuses what it cannot fix, with the fix first and the place', () => {
  const cases = [
    ['script', '<script>x()</script>', /^Remove the <script> element: start\.html line 1\./],
    ['onclick', '<div onclick="x()">x</div>',
      /Remove the attribute onclick from <div>: start\.html line 1, "x\(\)"/],
    ['href', '<a href="https://example.com/">Out</a>',
      /Mark the link with data-to="<screen id>" in place of href/],
    ['target', '<a data-to="gone">Gone</a>', /Set data-to of <a> to one of the screens: start/],
    ['label', '<button type="button" data-to="start"></button>',
      /Give <button> data-to="start" a text or an aria-label/],
    ['cell', '<table><tbody><tr><td data-to="start">x</td></tr></tbody></table>',
      /Move data-to from <td> to an element inside it/],
    ['item', '<ul><li data-to="start">x</li></ul>', /Move data-to from <li>/],
    ['both', '<a href="start.html" data-to="start">x</a>',
      /Remove href from <a>, because data-to sets it/],
    ['svg-child', '<svg><rect data-to="start" aria-label="x" width="1" height="1"/></svg>',
      /Move data-to from <rect>/],
    ['nested', '<div data-to="start"><span data-to="start">x</span></div>',
      /Mark only one of two nested/],
    ['missing', '<img src="{{checkout}}/assets/gone.png" alt="x">',
      /Fix src of <img>, no such file/],
    ['svg-file', '<img src="{{checkout}}/assets/icon.svg" alt="x">',
      /draw an SVG file as <svg> in the page/],
    ['secret', '<img src="{{checkout}}/.env" alt="x">', /the name looks like a secret/],
    ['outside', '<img src="{{checkout}}/../outside.png" alt="x">', /outside the checkout/],
    ['relative', '<img src="assets/logo.png" alt="x">', /for src of <img>/],
    ['hosted-sheet', '<link rel="stylesheet" href="https://example.com/a.css">',
      /Put <link> only inside <head>/],
    ['hosted-url', '<div style="background:url(https://example.com/a.png)">x</div>',
      /in CSS: start\.html line 1/],
    ['bad-ref', '<div title="&copy;">x</div>', /Write the character itself, or &amp;/],
  ];
  for (const [name, body, expected] of cases) assert.match(refusalOf(name, body), expected, name);
});

test('the pack refuses a hosted sheet, a wrong criterion and an unreachable screen', () => {
  const head = (extra) => '<!doctype html><html lang="en" data-criteria="ac-1 ac-1 x"><head>'
    + '<meta charset="utf-8">'
    + `<title>Start</title>${extra}</head><body><p>x</p></body></html>`;
  const where = fixture('page-head', {
    'start.html': head('<link rel="stylesheet" href="https://example.com/a.css">'),
    'other.html': DETAIL.replace('data-to="start"', 'data-to="other"'),
  });
  const { status, out } = run(where, packArgs(where));
  assert.equal(status, 0);
  assert.match(out, /Link a sheet only as <link rel="stylesheet" href="\{\{checkout\}\}\/<path>">/);
  assert.match(out, /List each ac-<N> once in data-criteria: start\.html line 1, "ac-1"/);
  assert.match(out, /List only ac-<N> in data-criteria: start\.html line 1, "x"/);
  const clean = head('').replace(' data-criteria="ac-1 ac-1 x"', '');
  const other = DETAIL.replace('data-to="start"', 'data-to="other"');
  const reach = fixture('reach', { 'start.html': clean, 'other.html': other });
  assert.match(run(reach, packArgs(reach)).out,
    /Add a data-to link to screen other on a screen that start reaches/);
});

// withVersions writes index.json and each file of versions, { '<type>/v<N>/<file>': text },
// into the artifact folder of where. extra adds members to the version of index.json.
function withVersions(where, versions, extra = {}) {
  const artifacts = new Map();
  for (const [place, text] of Object.entries(versions)) {
    const [type, folder] = place.split('/');
    const number = Number(folder.slice(1));
    if (!artifacts.has(type)) artifacts.set(type, []);
    artifacts.get(type).push({ id: `av_${type}${number}`, number, ...extra[place] });
    const file = path.join(where.artifacts, type, 'main', place.slice(type.length + 1));
    if (text !== null) write(file, text);
  }
  const index = [...artifacts].map(([type, list]) => ({
    type, name: 'main', approved_version: null,
    newest_version: Math.max(...list.map((one) => one.number)), versions: list,
  }));
  write(path.join(where.artifacts, 'index.json'), JSON.stringify({ artifacts: index }));
}

const criteriaOf = (...ids) => JSON.stringify({
  summary: 'x',
  criteria: ids.map((id) => ({ id: id.replace(' removed', ''), text: 'x', check: 'Tests',
    ...(id.endsWith(' removed') ? { removed: { reason: 'x' } } : {}) })),
});

test('each data-criteria id is a criterion of the newest acceptance criteria', () => {
  const page = (marks) => DETAIL.replace('data-criteria="ac-2"', `data-criteria="${marks}"`);
  const where = fixture('criteria', { 'start.html': page('ac-1 ac-2 ac-9') });
  // Version 2 is of a cancelled run, so version 1 is the newest.
  withVersions(where, {
    'acceptance-criteria/v1/acceptance-criteria.json': criteriaOf('ac-1', 'ac-2 removed', 'ac-3'),
    'acceptance-criteria/v2/acceptance-criteria.json': criteriaOf('ac-1', 'ac-2', 'ac-9'),
  }, { 'acceptance-criteria/v2/acceptance-criteria.json': { cancelled: true } });
  const failed = run(where, packArgs(where));
  assert.ok(red(failed), failed.out);
  const fix = 'List only live criteria in data-criteria: start.html line 2';
  assert.ok(failed.out.includes(`${fix}, "ac-2".`), failed.out);
  assert.ok(failed.out.includes(`${fix}, "ac-9".`), failed.out);
  assert.match(failed.out, /Packed nothing: 2 findings\./);
  const passed = fixture('criteria-pass', { 'start.html': page('ac-1 ac-3') });
  withVersions(passed, {
    'acceptance-criteria/v1/acceptance-criteria.json': criteriaOf('ac-1', 'ac-2 removed', 'ac-3'),
  });
  assert.equal(run(passed, packArgs(passed)).status, 0);
  // With no criteria to read, or criteria that do not parse, the pack checks no id.
  const none = fixture('criteria-none', { 'start.html': page('ac-9') });
  assert.equal(run(none, packArgs(none)).status, 0);
  withVersions(none, { 'acceptance-criteria/v1/acceptance-criteria.json': '{' });
  assert.equal(run(none, packArgs(none)).status, 0);
});

test('with no index.json, the newest criteria are in the highest version folder', () => {
  const page = DETAIL.replace('data-criteria="ac-2"', 'data-criteria="ac-1 ac-9"');
  const where = fixture('criteria-folders', { 'start.html': page });
  const file = (number, ...ids) => write(path.join(where.artifacts, 'acceptance-criteria', 'main',
    `v${number}`, 'acceptance-criteria.json'), criteriaOf(...ids));
  file(1, 'ac-1', 'ac-9');
  file(2, 'ac-1');
  const failed = run(where, packArgs(where));
  assert.ok(red(failed), failed.out);
  assert.match(failed.out, /^List only live criteria in data-criteria: start\.html line 2, "ac-9"\.$/m);
  file(10, 'ac-1', 'ac-9');
  assert.equal(run(where, packArgs(where)).status, 0);
  // An index.json that lists no acceptance criteria also leaves the folders to count.
  withVersions(where, { 'spec/v1/spec.md': null });
  file(11, 'ac-1');
  assert.ok(red(run(where, packArgs(where))));
});

test('each screen of a point "Mockup screen:" of the newest spec has a page', () => {
  const spec = (...ids) => ['## Changes', '', '### Reply', '',
    ...ids.map((id) => `- Mockup screen: \`${id}\`.`), '', '```', '- Mockup screen: `in-code`',
    '- Mockup screen: Not an id', '```', ''].join('\n');
  const where = fixture('spec-screens', { 'start.html': DETAIL });
  withVersions(where, {
    'spec/v1/spec.md': spec('start', 'export-replies'),
    'spec/v2/spec.md': spec('start', 'export-replies', 'reply-list'),
  }, { 'spec/v2/spec.md': { cancelled: true } });
  const failed = run(where, packArgs(where));
  assert.ok(red(failed), failed.out);
  assert.equal(failed.out, 'Add a page for this screen of the spec: spec/main/v1/spec.md, '
    + '"export-replies".\nPacked nothing: 1 finding.\n');
  write(path.join(where.pages, 'export-replies.html'), DETAIL);
  write(path.join(where.pages, 'start.html'),
    DETAIL.replace('data-to="start"', 'data-to="export-replies"'));
  const passed = run(where, packArgs(where));
  assert.equal(passed.status, 0, passed.out);
  // The line of a screen id of 32 characters has at most 100 characters.
  const long = 'a'.repeat(32);
  withVersions(where, { 'spec/v3/spec.md': spec('start', 'export-replies', long) });
  const [line] = run(where, packArgs(where)).out.split('\n');
  assert.equal(line, `Add a page for this screen of the spec: spec/main/v3/spec.md, "${long}".`);
  assert.ok(line.length <= 100, line);
  withVersions(where, { 'spec/v1/spec.md': spec('start', 'export-replies') });
  // A dropped page is no page of its screen.
  write(path.join(where.pages, 'export-replies.html'), `<!-- dropped -->\n${DETAIL}`);
  assert.match(run(where, packArgs(where)).out, /^Add a page for this screen of the spec/m);
  // With no spec, the pack checks no screen of it.
  const none = fixture('spec-screens-none', { 'start.html': DETAIL });
  assert.equal(run(none, packArgs(none)).status, 0);
});


test('a point "Mockup screen:" of the newest spec has exactly one screen id', () => {
  const where = fixture('spec-points', { 'start.html': DETAIL });
  const spec = (point) => ['## Changes', '', '### Reply', '', point,
    '- The reply lists the hours.', '', '## Not in this work item', '',
    '- **The rest of the reply**: only the hours change.', ''].join('\n');
  const packed = (point) => {
    withVersions(where, { 'spec/v1/spec.md': spec(point) });
    return run(where, packArgs(where));
  };
  // The id may have backticks and a full stop, and any list marker.
  for (const point of ['- Mockup screen: `start`.', '- Mockup screen: start', '* Mockup screen:start.',
    '1. Mockup screen: `start`']) {
    assert.equal(packed(point).status, 0, point);
  }
  // Words after the id, two ids, no id, a name that is no id and an id of 33 characters.
  for (const [point, shown] of [
    ['- Mockup screen: `start`, the list.', 'Mockup screen: `start`, the list.'],
    ['- Mockup screen: `start` `other`', 'Mockup screen: `start` `other`'],
    ['- Mockup screen: start other', 'Mockup screen: start other'],
    ['- Mockup screen:', 'Mockup screen:'],
    ['- Mockup screen: ``.', 'Mockup screen: ``.'],
    ['- Mockup screen: Start', 'Mockup screen: Start'],
    ['- Mockup screen: `start.', 'Mockup screen: `start.'],
    [`- Mockup screen: ${'a'.repeat(33)}`, `Mockup screen: ${'a'.repeat(33)}`],
    // Each list marker, and a point indented by 2 spaces.
    ['* Mockup screen: two ids', 'Mockup screen: two ids'],
    ['1. Mockup screen: two ids', 'Mockup screen: two ids'],
    ['  - Mockup screen: two ids', 'Mockup screen: two ids'],
  ]) {
    const failed = packed(point);
    assert.ok(red(failed), point);
    assert.equal(failed.out, 'Stop with "Blocked: needs spec": this point of the spec does not '
      + `have exactly one screen id: spec/main/v1/spec.md, "${shown}".\nPacked nothing: 1 `
      + 'finding.\n');
  }
  // The same screen id in two parts, with no page, is one finding.
  withVersions(where, { 'spec/v1/spec.md': ['## Changes', '', '### Reply', '',
    '- Mockup screen: `export`.', '', '### List', '', '- Mockup screen: `export`.', '']
    .join('\n') });
  assert.equal(run(where, packArgs(where)).out, 'Add a page for this screen of the spec: '
    + 'spec/main/v1/spec.md, "export".\nPacked nothing: 1 finding.\n');
  // The designer stops on that line, because only the spec writer changes the spec.
  const designer = fs.readFileSync(path.join(__dirname, '..', 'modules', 'software-factory',
    'agents', 'designer.md'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(designer.includes('If `pack-mockups.cjs` prints a line that starts with `Stop with '
    + '"Blocked: needs spec"`, because a `Mockup screen:` point of the spec does not have '
    + 'exactly one screen id: `Blocked: needs spec`.'));
});

test('an index.json that lists no version of the spec that counts, or that cannot be read, '
  + 'gives no spec to check', () => {
  const spec = ['## Changes', '', '### Reply', '', '- Mockup screen: `export-replies`.', '']
    .join('\n');
  // The one version of the spec is of a cancelled run: the folder v1 is no newest version.
  const cancelled = fixture('spec-cancelled', { 'start.html': DETAIL });
  withVersions(cancelled, { 'spec/v1/spec.md': spec }, { 'spec/v1/spec.md': { cancelled: true } });
  assert.equal(run(cancelled, packArgs(cancelled)).status, 0);
  // The same spec in a version that counts has a screen with no page.
  const counted = fixture('spec-counted', { 'start.html': DETAIL });
  withVersions(counted, { 'spec/v1/spec.md': spec });
  assert.ok(red(run(counted, packArgs(counted))));
  // An index.json that is no file cannot be read: the highest folder is not the newest then.
  const unread = fixture('spec-unread', { 'start.html': DETAIL });
  write(path.join(unread.artifacts, 'spec', 'main', 'v1', 'spec.md'), spec);
  fs.mkdirSync(path.join(unread.artifacts, 'index.json'));
  assert.equal(run(unread, packArgs(unread)).status, 0);
  // With no index.json, the highest folder is the newest version.
  fs.rmdirSync(path.join(unread.artifacts, 'index.json'));
  assert.ok(red(run(unread, packArgs(unread))));
});

test('a page has no path of the machine the run is on, but a checkout address', () => {
  const body = (text) => START.replace('<div class="logo"></div>', text);
  const where = fixture('machine', { 'start.html': body('<p>See /workspace/src/a.ts</p>'),
    'detail.html': DETAIL });
  const failed = run(where, packArgs(where));
  assert.ok(red(failed), failed.out);
  assert.equal(failed.out, 'Remove the path of the machine the run is on: start.html line 8, '
    + '"/workspace/src/a.ts".\nPacked nothing: 1 finding.\n');
  // As in a Markdown text, a route in a <code> element is no such path: a method and the
  // path, or the path of a link address that the page shows. A route as a label is none either.
  const routes = [
    '<p>Open <code>GET /workspace/settings</code></p>',
    '<p>https://app.example.com/workspace/settings is <code>/workspace/settings</code></p>',
    '<nav><span>/workspace</span></nav>',
  ];
  for (const text of routes) {
    write(path.join(where.pages, 'start.html'), body(text));
    const shown = run(where, packArgs(where));
    assert.equal(shown.status, 0, `${text}\n${shown.out}`);
  }
  // Outside a <code> element, or with no link that shows it, a path is one.
  for (const text of ['<p>https://app.example.com/workspace/settings is /workspace/settings</p>',
    '<p><code>/workspace/settings</code></p>', '<p>/workspace/settings</p>']) {
    write(path.join(where.pages, 'start.html'), body(text));
    assert.match(run(where, packArgs(where)).out,
      /^Remove the path of the machine the run is on: start\.html line 8, "\/workspace\/settings"/,
      text);
  }
  // The home folder of the user is such a path too.
  write(path.join(where.pages, 'start.html'), body('<p title="/home/sam/notes.txt">x</p>'));
  assert.equal(run(where, packArgs(where)).status, 0);
  assert.match(run({ ...where, home: '/home/sam' }, packArgs(where)).out,
    /^Remove the path of the machine the run is on: start\.html line 8, "\/home\/sam\/notes\.txt"/);
  write(path.join(where.checkout, '.qory', 'repositories', 'lib', 'logo.png'), PNG);
  write(path.join(where.pages, 'start.html'),
    body('<img src="{{checkout}}/.qory/repositories/lib/logo.png" alt="Logo">'));
  // A sheet of the target is no text of the page, also after an unpack.
  write(path.join(where.checkout, 'assets', 'base.css'), '.a::after{content:"/workspace/x"}\n');
  const passed = run(where, packArgs(where));
  assert.equal(passed.status, 0, passed.out);
  const v1 = path.join(where.artifacts, 'mockup', 'main', 'v1');
  fs.mkdirSync(v1, { recursive: true });
  for (const name of namesOf(where.draft)) {
    fs.copyFileSync(path.join(where.draft, name), path.join(v1, name));
  }
  const pages = path.join(where.artifacts, 'again', 'mockup-pages');
  assert.equal(run(where, [`--unpack=${v1}`, `--pages=${pages}`]).status, 0);
  const again = run({ ...where, pages }, packArgs({ ...where, pages }));
  assert.equal(again.status, 0, again.out);
});

test('the pack script finds a path of the machine as the checks of running-a-workflow do', () => {
  // The pack script is in another skill folder, so it has a copy of the pattern.
  const { machinePattern } = require(path.join(__dirname,
    '../modules/core/skills/running-a-workflow/lib/markdown.cjs'));
  for (const home of ['/home/sam', '/home/sam/', '/root', '/', 'relative', null]) {
    assert.equal(pack.machinePattern(home).source, machinePattern(home).source, String(home));
  }
  // The route exemption: routes and ROUTE of lib/markdown.cjs, which it does not export.
  const markdown = fs.readFileSync(path.join(__dirname,
    '../modules/core/skills/running-a-workflow/lib/markdown.cjs'), 'utf8');
  assert.ok(markdown.includes(`const ROUTE = ${pack.ROUTE};`), 'ROUTE differs');
  const body = (fn) => fn.toString().replace(/^function \w+/, '');
  const routes = /^function routes\(text\) \{\n[\s\S]*?\n\}$/m.exec(markdown);
  assert.ok(routes, 'lib/markdown.cjs has no function routes');
  assert.equal(body(pack.machineRoutes), routes[0].replace(/^function routes/, ''));
});

test('a finding in an inlined sheet names the sheet, and no line passes 200 characters', () => {
  const where = fixture('sheet', { 'start.html': START, 'detail.html': DETAIL });
  // Only the text search of contract.md finds an address in a string.
  write(path.join(where.checkout, 'assets', 'app.css'),
    '.a::after{content:"url(https://example.com/x.png)"}');
  const { status, out } = run(where, packArgs(where));
  assert.equal(status, 0);
  assert.match(out, /^Use only a data: picture.*: start\.html line 4, the sheet assets\/app\.css/m);
  for (const line of out.split('\n')) assert.ok(line.length <= 200, line);
});

test('the pack drops each refused declaration and rule of an inlined sheet', () => {
  const where = fixture('sheet-drops', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'), [
    '.a{color:red;background:-webkit-image-set("logo.png" 1x);margin:0}',
    '.b{background:image(x.png)}',
    '.c{BEHAVIOR:url(x.htc)}',
    '.d::after{content:attr(data-x)}',
    '@media print{@import "base.css";.e{color:blue}}',
    '@namespace svg url(http://www.w3.org/2000/svg);',
    '@-moz-document url-prefix(){.f{color:red}}',
    '.ok{color:green}',
  ].join('\n'));
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out);
  assert.deepEqual(done.err.split('\n').filter(Boolean), [
    'Dropped: background:-webkit-image-set("logo.png" 1x); in assets/app.css',
    'Dropped: background:image(x.png) in assets/app.css',
    'Dropped: BEHAVIOR:url(x.htc) in assets/app.css',
    'Dropped: content:attr(data-x) in assets/app.css',
    'Dropped: @import "base.css"; in assets/app.css',
    'Dropped: @namespace svg url(http://www.w3.org/2000/svg); in assets/app.css',
    'Dropped: @-moz-document url-prefix(){.f{color:red}} in assets/app.css',
  ]);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.match(start, /\.a\{color:red;margin:0\}\n\.b\{\}\n\.c\{\}\n\.d::after\{\}\n/);
  assert.match(start, /@media print\{\.e\{color:blue\}\}\n\n\n\.ok\{color:green\}/);
});

test('an @import of the checkout is inlined, and a loop of imports is dropped', () => {
  const where = fixture('loop', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'), '@import "a.css" print;\n.app{}');
  write(path.join(where.checkout, 'assets', 'a.css'), '@import "app.css";\n.a{}');
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out);
  assert.match(done.err, /^Dropped: app\.css in a\.css of assets\/app\.css\n$/);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.match(start, /@media print\{\n\.a\{\}\}\n\.app\{\}/);
});

test('a sheet of 1 MiB with refused functions packs within 2 s', () => {
  const where = fixture('sheet-large', { 'start.html': START, 'detail.html': DETAIL });
  const n = Math.floor((MiB - 10) / 8);
  write(path.join(where.checkout, 'assets', 'app.css'), `a{b:${'image() '.repeat(n)}}`);
  const begin = Date.now();
  const done = run(where, packArgs(where));
  assert.ok(Date.now() - begin < 2000, `${Date.now() - begin} ms`);
  assert.equal(done.status, 0, done.out);
  write(path.join(where.checkout, 'assets', 'app.css'), 'a{}'.repeat(MiB / 3 + 1));
  const over = run(where, packArgs(where));
  assert.ok(red(over));
  assert.match(over.out, /the sheet has 1,048,578 bytes, over the limit of a page/);
});

test('a refused rule around an @import packs with neither, with no stack trace', () => {
  const where = fixture('sheet-overlap', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(where.checkout, 'assets', 'app.css'),
    '@document x{a:image(}; @import "base.css"; )');
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out + done.err);
  // The @import stands inside image( in the block of @document, so a browser loads nothing.
  assert.deepEqual(done.err.split('\n').filter(Boolean), [
    'Dropped: @document x{a:image(} in assets/app.css',
    'Dropped: @import "base.css"; in assets/app.css']);
  const start = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.match(start, /<style data-sheet="assets\/app\.css">; {2}\)<\/style>/);
});

test('a checkout path with a space, % or # packs and unpacks', () => {
  const page = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Start</title>'
    + '<link rel="stylesheet" href=" {{checkout}}/my styles/app 100%.css "></head>'
    + '<body><img src=" {{checkout}}/my images/logo #1.png " alt="Logo"></body></html>';
  const where = fixture('spaces', { 'start.html': page });
  write(path.join(where.checkout, 'my styles', 'app 100%.css'),
    '.a{background:url("../my images/logo 1.png")}');
  write(path.join(where.checkout, 'my images', 'logo #1.png'), PNG);
  // In a sheet, # starts a fragment, as in a browser.
  write(path.join(where.checkout, 'my images', 'logo 1.png'), PNG);
  const done = run(where, packArgs(where));
  assert.equal(done.status, 0, done.out + done.err);
  const packed = fs.readFileSync(path.join(where.draft, 'start.html'), 'utf8');
  assert.match(packed, /<style data-sheet="my styles\/app 100%\.css">\.a\{background:url\(data:/);
  assert.match(packed, /<img src="data:image\/png;base64,/);
  const v1 = path.join(where.artifacts, 'mockup', 'main', 'v1');
  fs.mkdirSync(v1, { recursive: true });
  for (const name of namesOf(where.draft)) {
    fs.copyFileSync(path.join(where.draft, name), path.join(v1, name));
  }
  const pages = path.join(where.artifacts, 'again', 'mockup-pages');
  assert.equal(run(where, [`--unpack=${v1}`, `--pages=${pages}`]).status, 0);
  assert.match(fs.readFileSync(path.join(pages, 'start.html'), 'utf8'),
    /<link rel="stylesheet" href="\{\{checkout\}\}\/my styles\/app 100%\.css">/);
});

test('a settings file of the checkout gets into no page as a sheet, font or picture', () => {
  const settings = 'true: 1\npassword: example\n';
  const sheet = fixture('yml-link', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(sheet.checkout, 'config', 'database.yml'), settings);
  fs.writeFileSync(path.join(sheet.pages, 'start.html'),
    START.replace('assets/app.css', 'config/database.yml'));
  const linked = run(sheet, packArgs(sheet));
  assert.ok(red(linked));
  assert.match(linked.out + linked.err, /Link only a \.css file of the checkout as a sheet/);
  const font = fixture('yml-font', { 'start.html': START, 'detail.html': DETAIL });
  write(path.join(font.checkout, 'config', 'database.yml'), settings);
  write(path.join(font.checkout, 'config', 'database.ttf'), settings);
  write(path.join(font.checkout, 'assets', 'app.css'), '@import "../config/database.yml";\n'
    + '@font-face{font-family:F;src:url(../config/database.yml),url(../config/database.ttf)}');
  const dropped = run(font, packArgs(font));
  assert.equal(dropped.status, 0, dropped.out);
  assert.deepEqual(dropped.err.split('\n').filter(Boolean), [
    'Dropped: ../config/database.yml in assets/app.css',
    'Dropped: ../config/database.yml in assets/app.css',
    'Dropped: ../config/database.ttf in assets/app.css',
  ]);
  const packed = fs.readFileSync(path.join(font.draft, 'start.html'), 'utf8');
  assert.doesNotMatch(packed, /password|dHJ1/);
  // A version whose page has a sheet of another type unpacks to nothing.
  const v1 = path.join(font.artifacts, 'mockup', 'main', 'v1');
  fs.mkdirSync(v1, { recursive: true });
  for (const name of namesOf(font.draft)) {
    fs.copyFileSync(path.join(font.draft, name), path.join(v1, name));
  }
  const page = path.join(v1, 'start.html');
  fs.writeFileSync(page, fs.readFileSync(page, 'utf8')
    .replace('data-sheet="assets/app.css"', 'data-sheet="config/database.yml"'));
  const pages = path.join(font.artifacts, 'again', 'mockup-pages');
  const unpacked = run(font, [`--unpack=${v1}`, `--pages=${pages}`]);
  assert.ok(red(unpacked));
  assert.match(unpacked.out + unpacked.err, /its sheet "config\/database\.yml" is no \.css file/);
  assert.deepEqual(fs.readdirSync(pages), []);
});

test('{{checkout}} is the nearest folder with .git, and never contains the home folder', () => {
  const page = DETAIL.replace('</body>', '<img src="{{checkout}}/assets/logo.png" alt="x"></body>');
  const where = fixture('git-top', { 'start.html': page });
  const deeper = path.join(where.checkout, 'src', 'app');
  fs.mkdirSync(deeper, { recursive: true });
  const fromDeeper = run({ ...where, checkout: deeper }, packArgs(where));
  assert.equal(fromDeeper.status, 0, fromDeeper.out + fromDeeper.err);
  // A .git file, as in a worktree, marks a checkout too; git settings are not read.
  fs.rmSync(path.join(where.checkout, '.git'), { recursive: true });
  fs.writeFileSync(path.join(where.checkout, '.git'), 'gitdir: /elsewhere\n');
  assert.equal(run({ ...where, checkout: deeper }, packArgs(where)).status, 0);
  fs.rmSync(path.join(where.checkout, '.git'));
  const none = run(where, packArgs(where));
  assert.ok(red(none));
  assert.match(none.out, /Fix src of <img>, the working folder is in no git checkout/);
  const home = path.join(where.checkout, 'home');
  fs.mkdirSync(home);
  fs.mkdirSync(path.join(where.checkout, '.git'));
  const fromHome = run({ ...where, home }, packArgs(where));
  assert.equal(fromHome.status, 2);
  assert.match(fromHome.err, /contains the home folder/);
});

test('with no entry in the user database, the home folder comes from $HOME', (t) => {
  const where = fixture('no-passwd', { 'start.html': DETAIL });
  const saved = process.env.HOME;
  t.after(() => { process.env.HOME = saved; });
  process.env.HOME = path.join(where.checkout, 'home');
  fs.mkdirSync(process.env.HOME);
  const userInfo = () => { throw new Error('no passwd entry'); };
  const result = { out: '', err: '' };
  const status = pack.main(packArgs(where), {
    artifacts: where.artifacts, cwd: where.checkout, userInfo,
    stdout: { write: (chunk) => { result.out += chunk; } },
    stderr: { write: (chunk) => { result.err += chunk; } },
  });
  assert.equal(status, 2, result.out + result.err);
  assert.match(result.err, /contains the home folder/);
});

test('a .ttf file packs only with a table directory after its first four bytes', () => {
  const table = (tag) => Buffer.concat([Buffer.from(tag, 'latin1'), Buffer.alloc(12)]);
  const font = (count, tags) => Buffer.concat([Buffer.from([0, 1, 0, 0, 0, count]),
    Buffer.alloc(6), ...tags.map(table)]);
  const cases = [
    [font(2, ['cmap', 'glyf']), 0], [font(0, []), 1], [font(65, ['cmap']), 1],
    [font(1, ['\x00\x01ab']), 1], [font(2, ['cmap']), 1],
  ];
  for (const [bytes, status] of cases) {
    const where = fixture(`ttf-${status}-${bytes.length}-${bytes[5]}`,
      { 'start.html': START, 'detail.html': DETAIL });
    write(path.join(where.checkout, 'assets', 'f.ttf'), bytes);
    write(path.join(where.checkout, 'assets', 'app.css'),
      '@font-face{font-family:F;src:url(f.ttf)}');
    const done = run(where, packArgs(where));
    assert.equal(done.status, 0, done.out);
    const dropped = /Dropped: f\.ttf in assets\/app\.css/.test(done.err);
    assert.equal(dropped, status === 1, bytes.toString('hex'));
  }
});

test('a page with the mark is dropped and reported, and the start must be a page', () => {
  const where = fixture('dropped', {
    'start.html': DETAIL, 'gone.html': `${pack.DROPPED_MARK}\n<p>old</p>`,
    'Bad Name.html': pack.DROPPED_MARK,
  });
  const done = run(where, packArgs(where));
  assert.match(done.err, /Dropped: Bad Name\.html\nDropped: gone\.html/);
  assert.equal(done.status, 0, done.out);
  const wrong = run(where, packArgs(where, 'gone'));
  assert.equal(wrong.status, 2);
  assert.match(wrong.err, /Set --start to one of: start\./);
});

test('the pack reads a page only as a plain file of the pages folder', () => {
  const cases = {
    symlink: (where) => fs.symlinkSync(path.join(where.checkout, 'assets', 'base.css'),
      path.join(where.pages, 'next.html')),
    hardlink: (where) => fs.linkSync(path.join(where.checkout, 'assets', 'base.css'),
      path.join(where.pages, 'next.html')),
    folder: (where) => fs.mkdirSync(path.join(where.pages, 'next.html')),
  };
  for (const [name, make] of Object.entries(cases)) {
    const where = fixture(`page-${name}`, { 'start.html': DETAIL });
    make(where);
    const result = run(where, packArgs(where));
    assert.ok(red(result), name);
    assert.match(result.out + result.err, /it is a link or a folder/, name);
    assert.deepEqual(fs.readdirSync(where.draft), [], name);
  }
  // A screen may be named secrets: the secret names apply to files of the checkout.
  const named = fixture('page-secrets', { 'secrets.html': DETAIL.replace('"start"', '"secrets"') });
  assert.equal(run(named, packArgs(named, 'secrets')).status, 0);
});

test('--unpack and --check read a version file only as a plain file', () => {
  for (const kind of ['symlink', 'hardlink']) {
    const where = fixture(`version-${kind}`, { 'start.html': DETAIL });
    const v1 = path.join(where.artifacts, 'mockup', 'main', 'v1');
    for (const [name, bytes] of version()) write(path.join(v1, name), bytes);
    const other = path.join(where.checkout, 'assets', 'next.html');
    fs.renameSync(path.join(v1, 'next.html'), other);
    if (kind === 'symlink') fs.symlinkSync(other, path.join(v1, 'next.html'));
    else fs.linkSync(other, path.join(v1, 'next.html'));
    const checked = run(where, [`--check=${v1}`]);
    assert.ok(red(checked), kind);
    assert.match(checked.out, /next\.html is a link\.\nChecked nothing: 1 finding\.\n$/, kind);
    const pages = path.join(where.artifacts, 'again', 'mockup-pages');
    const unpacked = run(where, [`--unpack=${v1}`, `--pages=${pages}`]);
    assert.ok(red(unpacked), kind);
    assert.match(unpacked.out, /has next\.html as a link or a folder/, kind);
    assert.deepEqual(fs.readdirSync(pages), [], kind);
  }
});

test('folders outside the artifact folder or with another name are refused', () => {
  const where = fixture('folders', { 'start.html': DETAIL });
  const other = path.join(where.artifacts, 'other');
  fs.mkdirSync(other);
  const err = (pages, out) => run(where, [`--pages=${pages}`, `--out=${out}`, '--start=start']).err;
  assert.match(err(where.pages, other), /Set --out to a folder named mockup-draft/);
  assert.match(err(other, where.draft), /Set --pages to a folder named mockup-pages/);
  assert.match(err(where.pages, `${tmp}/mockup-draft`), /Set --out to a folder under/);
  assert.match(run(where, [`--check=${tmp}`]).err, /Set --check to a folder under/);
  for (const [pages, out] of [[where.pages, other], [other, where.draft]]) {
    assert.equal(run(where, [`--pages=${pages}`, `--out=${out}`, '--start=start']).status, 2);
  }
  write(path.join(where.pages, 'Bad.html'), 'x');
  const named = run(where, packArgs(where));
  assert.ok(red(named));
  assert.match(named.out, /at most 32 lower-case.*\nPacked nothing: 1 finding\.\n$/);
});

test('--check exits 0 on a pass and with findings, 2 on bad arguments, 3 on unreadable files', () => {
  const where = fixture('check', {});
  const dir = path.join(where.artifacts, 'mockup', 'main', 'v1');
  for (const [name, bytes] of version()) write(path.join(dir, name), bytes);
  assert.equal(run(where, [`--check=${dir}`]).status, 0);
  write(path.join(dir, 'start.png'), 'x');
  const found = run(where, [`--check=${dir}`]);
  assert.ok(red(found));
  assert.match(found.out, /^Remove the file from the version, or list it as a screen/);
  assert.equal(run(where, ['--check']).status, 2);
  assert.equal(run(where, [`--check=${dir}`, '--start=a']).status, 2);
  assert.equal(run(where, []).status, 2);
  assert.equal(run(where, ['--pages=a', '--out=b']).status, 2);
  const usage = /^Use --pages, --out, --start, --unpack or --check/;
  assert.match(run(where, ['--browser=/bin/sh']).err, usage);
  assert.equal(run(where, [`--check=${path.join(where.artifacts, 'gone')}`]).status, 2);
  write(path.join(dir, 'screens.json'), '{"start":');
  const json = run(where, [`--check=${dir}`]);
  assert.ok(red(json));
  assert.match(json.out, /^Write screens\.json as UTF-8 JSON .*\nChecked .*: 4 files, 1 finding\./);
  fs.rmSync(path.join(dir, 'screens.json'));
  assert.ok(red(run(where, [`--check=${dir}`])));
  const unreadable = path.join(dir, 'start.html');
  fs.chmodSync(unreadable, 0);
  const blocked = run(where, [`--check=${dir}`]);
  fs.chmodSync(unreadable, 0o644);
  if (process.getuid && process.getuid() !== 0) assert.equal(blocked.status, 3);
  const noRoot = run({ ...where, artifacts: path.join(tmp, 'no-artifacts') }, packArgs(where));
  assert.equal(noRoot.status, 3);
  assert.match(noRoot.err, /^Make the artifact folder .* readable: it cannot be read\.\n$/);
});

test('--check and --unpack open no file over its limit, nor any past 10 files', () => {
  const where = fixture('check-sizes', {});
  const dir = path.join(where.artifacts, 'mockup', 'main', 'v1');
  const pages = path.join(where.artifacts, 'out', 'mockup-pages');
  const reset = () => {
    fs.rmSync(dir, { recursive: true, force: true });
    for (const [name, bytes] of version()) write(path.join(dir, name), bytes);
  };
  const open = fs.openSync;
  const opened = [];
  fs.openSync = (file, ...rest) => {
    opened.push(path.basename(String(file)));
    return open(file, ...rest);
  };
  const runs = [];
  const step = (label, argv, make) => {
    reset();
    make();
    opened.length = 0;
    const started = Date.now();
    const done = run(where, argv);
    runs.push({ label, ms: Date.now() - started, opened: [...opened], ...done });
  };
  const GB = 1900 * 1024 * 1024;
  const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  try {
    step('big', [`--check=${dir}`], () => {
      write(path.join(dir, 'big.png'), '');
      fs.truncateSync(path.join(dir, 'big.png'), GB);
    });
    step('page', [`--check=${dir}`], () => fs.truncateSync(path.join(dir, 'start.html'), GB));
    step('screens', [`--check=${dir}`],
      () => fs.truncateSync(path.join(dir, 'screens.json'), 64 * 1024 + 1));
    step('many', [`--check=${dir}`], () => {
      for (let i = 0; i < 8; i += 1) write(path.join(dir, `x${i}.png`), 'x');
    });
    step('unpack page', [`--unpack=${dir}`, `--pages=${pages}`],
      () => fs.truncateSync(path.join(dir, 'start.html'), GB));
    step('unpack screens', [`--unpack=${dir}`, `--pages=${pages}`],
      () => fs.truncateSync(path.join(dir, 'screens.json'), 64 * 1024 + 1));
  } finally {
    fs.openSync = open;
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const [big, page, screens, many, unpackPage, unpackScreens] = runs;
  const bytes = (name) => version().get(name).length;
  const checked = (n, count) => `Checked ${dir}: ${n} files, ${count}.\n`;
  const total = (n) => 'Cut the version to 10 MiB (10,485,760 bytes), such as with smaller '
    + 'pictures: '
    + `the version folder, "${grouped(n)} bytes".\n`;
  const anew = `Write each page anew, with no --unpack: ${dir} has`;
  // Each run takes a few ms; the limit leaves room for a slow machine.
  for (const r of runs) assert.ok(r.ms < 1000, `${r.label}: ${r.ms} ms`);
  assert.deepEqual(big.opened, ['next.html', 'screens.json', 'start.html']);
  assert.equal(big.out, total(GB + bytes('screens.json') + bytes('start.html') + bytes('next.html'))
    + 'Remove the file from the version, or list it as a screen in screens.json: big.png.\n'
    + checked(4, '2 findings'));
  assert.deepEqual(page.opened, ['next.html', 'screens.json']);
  assert.equal(page.out, total(GB + bytes('screens.json') + bytes('next.html'))
    + 'Cut the page to 1 MiB (1,048,576 bytes), such as with smaller pictures: start.html, '
    + `"${grouped(GB)} bytes".\n`
    + checked(3, '2 findings'));
  assert.deepEqual(screens.opened, ['next.html', 'start.html']);
  assert.equal(screens.out, 'Cut screens.json to 64 KiB (65,536 bytes): screens.json, '
    + '"65,537 bytes".\n'
    + checked(3, '1 finding'));
  assert.deepEqual(many.opened, []);
  assert.equal(many.out, 'Keep at most 10 files in the version: the version folder, '
    + `"11 files".\n${checked(11, '1 finding')}`);
  assert.deepEqual(unpackPage.opened, ['screens.json']);
  assert.equal(unpackPage.out, `${anew} start.html with ${grouped(GB)} bytes, over its limit `
    + 'of 1 MiB (1,048,576 bytes).\n'
    + 'Unpacked nothing: 1 finding.\n');
  assert.deepEqual(unpackScreens.opened, []);
  assert.equal(unpackScreens.out, `${anew} screens.json with 65,537 bytes, over its limit of `
    + '64 KiB (65,536 bytes).\nUnpacked nothing: 1 finding.\n');
});

test('readPage reads at most limit + 1 bytes, into a buffer of the file size', () => {
  const dir = path.join(tmp, 'read-page');
  write(path.join(dir, 'small.txt'), 'abcde');
  write(path.join(dir, 'empty.txt'), '');
  write(path.join(dir, 'big.txt'), '');
  fs.truncateSync(path.join(dir, 'big.txt'), 1900 * 1024 * 1024);
  assert.equal(pack.readPage(path.join(dir, 'small.txt'), 10).toString(), 'abcde');
  assert.equal(pack.readPage(path.join(dir, 'small.txt'), 3).toString(), 'abcd');
  assert.equal(pack.readPage(path.join(dir, 'empty.txt')).length, 0);
  // The buffer of a small file is the file size and one byte, not the limit.
  assert.equal(pack.readPage(path.join(dir, 'small.txt')).buffer.byteLength, 6);
  assert.equal(pack.readPage(path.join(dir, 'big.txt')).length, pack.MAX_PAGE_BYTES + 1);
});

test('readPage grows its buffer when the file is longer than fstat reported', () => {
  const file = path.join(tmp, 'read-grow.txt');
  const text = 'abcdefghijklmnopqrstuvwxyz';
  write(file, text);
  const fstat = fs.fstatSync;
  fs.fstatSync = (fd, ...rest) => Object.assign(fstat(fd, ...rest), { size: 2 });
  try {
    // fstat reports 2 bytes, so the buffer of 3 bytes doubles until it holds limit + 1 bytes
    // or the whole file.
    assert.equal(pack.readPage(file, 20).toString(), text.slice(0, 21));
    assert.equal(pack.readPage(file, 100).toString(), text);
    assert.equal(pack.readPage(file, 1).toString(), text.slice(0, 2));
  } finally {
    fs.fstatSync = fstat;
  }
});

test('a sheet that grew after its stat is refused, read only up to a page', () => {
  const where = fixture('sheet-grew', { 'start.html': START, 'detail.html': DETAIL });
  const sheet = path.join(where.checkout, 'assets', 'app.css');
  write(sheet, `.a{color:red}/*${'x'.repeat(200)}*/`);
  const stat = fs.statSync;
  fs.statSync = (file, ...rest) => {
    const found = stat(file, ...rest);
    return file === sheet ? Object.assign(found, { size: 10 }) : found;
  };
  let done;
  try {
    done = run(where, packArgs(where));
  } finally {
    fs.statSync = stat;
  }
  assert.ok(red(done));
  assert.equal(done.out, 'Pack again when assets/app.css no longer changes: the sheet grew '
    + 'past 10 bytes while the pack read it: start.html line 4, "{{checkout}}/assets/app.css".\n'
    + 'Packed nothing: 1 finding.\n');
});

test('readPage refuses a FIFO without blocking on its open', (t) => {
  const mkfifo = require('node:child_process').spawnSync('mkfifo',
    [path.join(tmp, 'read-fifo')]);
  if (mkfifo.error || mkfifo.status !== 0) {
    t.skip('mkfifo is not on PATH');
    return;
  }
  assert.throws(() => pack.readPage(path.join(tmp, 'read-fifo')),
    { message: `Replace ${path.join(tmp, 'read-fifo')} with a regular file: it is not one, `
      + 'such as a FIFO.' });
});

// Pages of nearly 1 MiB that a slow checker would take minutes on, or overflow the stack.
const MiB = 1024 * 1024;
const LARGE = {
  'nested-div': () => { const n = 90000; return `${'<div>'.repeat(n)}x${'</div>'.repeat(n)}`; },
  'data-attributes': () => {
    let attrs = '';
    for (let i = 0; attrs.length < MiB - 1000; i += 1) attrs += ` data-a${i.toString(36)}`;
    return `<div${attrs}>x</div>`;
  },
  'refused-attributes': () => {
    let attrs = '';
    for (let i = 0; attrs.length < MiB - 1000; i += 1) attrs += ` x${i.toString(36)}`;
    return `<div${attrs}>x</div>`;
  },
  'refused-elements': () => '<x></x>\n'.repeat(Math.floor((MiB - 1000) / 8)),
  'nested-span-link': () => {
    const n = 20000;
    return `<div data-to="start">${'<span>'.repeat(n)}x${'</span>'.repeat(n)}</div>`;
  },
};

for (const [name, body] of Object.entries(LARGE)) {
  test(`a page of 1 MiB with ${name} packs or fails within 10 s`, () => {
    const page = '<!doctype html><html lang="en"><head><meta charset="utf-8">'
      + `<title>Start</title></head><body>${body()}</body></html>`;
    assert.ok(Buffer.byteLength(page) <= MiB, `${Buffer.byteLength(page)} bytes`);
    const where = fixture(`large-${name}`, { 'start.html': page });
    const begin = Date.now();
    const result = run(where, packArgs(where));
    const ms = Date.now() - begin;
    assert.ok(ms < 10000, `${ms} ms`);
    assert.ok([0, 1].includes(result.status), result.err);
    assert.doesNotMatch(result.err, /\n {4}at /);
    assert.ok(result.out.split('\n').length <= 53, 'at most 50 findings and 2 more lines');
  });
}

test('the skill and the script state the same mark', () => {
  const skill = fs.readFileSync(path.join(path.dirname(script), 'SKILL.md'), 'utf8');
  assert.ok(skill.includes(pack.DROPPED_MARK));
});

test('the skill changes the unpacked pages after an unpack with no finding', () => {
  const skill = fs.readFileSync(path.join(path.dirname(script), 'SKILL.md'), 'utf8')
    .replace(/\s+/g, ' ');
  // An unpack into an empty folder has no finding: its pages are changed, not written anew. An
  // unpack with no such mockup exits 0 with the finding "Write each page anew".
  assert.ok(skill.includes('With a line that starts with "Write each page anew", any exit ' +
    'other than 0, or no such mockup, write each page anew. Otherwise change only the pages ' +
    "in `mockup-pages/` that a word or a criterion's changed text concerns. With the line " +
    '"The pages are already unpacked.", those are the pages that `mockup-pages/` had.'));
  assert.doesNotMatch(skill, /Otherwise, or when the unpack exits with 1/);
});

test('the pack script takes a criterion id in the one form of the software workflow', () => {
  // The pack script is in another skill folder, so it has a copy of the pattern.
  const { CRITERION_ID } = require(path.join(__dirname, '../modules/software-factory/skills/' +
    'running-a-software-workflow/lib/criterion.cjs'));
  const copy = /^const CRITERION = \/(.+)\/;$/m.exec(fs.readFileSync(script, 'utf8'));
  assert.ok(copy, 'pack-mockups.cjs has no CRITERION');
  assert.equal(copy[1], CRITERION_ID.source);
});
