// The names of the pictures of the changed pages: each page has a screenshot artifact of its
// own, page- and the words of its address path, such as page-orders for /orders and page-home for
// /, with one file <name>-<width>.png for each width.
'use strict';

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

module.exports = { PAGE_PICTURE, PAGES_NAME, listed, namedPages, pictureFile };
