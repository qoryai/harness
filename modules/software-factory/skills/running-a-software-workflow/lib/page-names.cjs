// The names of the pictures of the changed pages: each page has a screenshot artifact of its
// own, page- and the words of its address path, such as page-orders for /orders and page-home for
// /, with one file <name>-<width>.png for each width.
'use strict';

const { PAGE_WIDTHS } = require('./capture.cjs');

// The most characters of the name of an artifact in Qory Apiary.
const MOST_NAME = 64;
// The name of an artifact with pictures of pages. pages, with the files pages-<N>-<width>.png, is
// that of a work item from before each page had its own.
const PAGES_NAME = /^(?:pages|page-[a-z0-9-]+)$/;
const PAGE_PICTURE = /^(?:pages-[1-9][0-9]?|page-[a-z0-9-]+)-([1-9][0-9]{1,3})\.png$/;

const pictureFile = (name, width) => `${name}-${width}.png`;

// namedPages returns { path, name } of each of paths, in their order. A name that an earlier path
// has gets a number at its end.
function namedPages(paths) {
  const taken = new Set();
  return paths.map((path) => {
    const words = path.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const base = `page-${words || (path === '/' ? 'home' : 'other')}`;
    let name = base.slice(0, MOST_NAME).replace(/-$/, '');
    for (let number = 2; taken.has(name); number += 1) {
      name = `${base.slice(0, MOST_NAME - `-${number}`.length).replace(/-$/, '')}-${number}`;
    }
    taken.add(name);
    return { path, name };
  });
}

// listed returns words as one text, such as "/orders, /settings and /help".
const listed = (words) => (words.length < 2 ? words.join('')
  : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

// lacking returns the words for what files, the names of the pictures of the page { path, name },
// lacks: the path with no picture, such as "/orders at 1280 px" with some, or null with all.
function lacking({ path, name }, files) {
  const widths = PAGE_WIDTHS.filter((width) => !files.includes(pictureFile(name, width)));
  if (!widths.length) return null;
  return widths.length === PAGE_WIDTHS.length ? path : `${path} at ${listed(widths)} px`;
}

// unseenLine returns the sentence on words, what lacking returned for each page with no picture.
const unseenLine = (words) => `Nobody looked at the layout of ${listed(words)}: the run has no ` +
  `picture of ${words.length === 1 ? 'it' : 'them'}.`;

module.exports = { PAGE_PICTURE, PAGES_NAME, lacking, listed, namedPages, pictureFile,
  unseenLine };
