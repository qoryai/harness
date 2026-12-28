// The names of the pictures of the changed pages: each page has a screenshot artifact of its
// own, page- and the words of its address path, such as page-orders for /orders and page-home for
// /, or those of its name, for a page that a file opens (pageActions of lib/demo-script.cjs), with
// one file <name>-<width>.png for each width.
'use strict';

const { PAGE_WIDTHS } = require('./capture.cjs');

// The most characters of the name of an artifact in Qory Apiary.
const MOST_NAME = 64;
// The name of an artifact with pictures of pages. pages, with the files pages-<N>-<width>.png, is
// that of a work item from before each page had its own.
const PAGES_NAME = /^(?:pages|page-[a-z0-9-]+)$/;
const PAGE_PICTURE = /^(?:pages-[1-9][0-9]?|page-[a-z0-9-]+)-([1-9][0-9]{1,3})\.png$/;

// plainName returns text as the name of a page that a file opens or that has no picture: its
// letters, digits, spaces and , ' ( ) -, from its first letter or digit on, at most 80 characters.
const plainName = (text) => text.replace(/[^\p{L}\p{M}\p{N} ,'()-]+/gu, ' ').replace(/ {2,}/g, ' ')
  .replace(/^[^\p{L}\p{N}]+/u, '').slice(0, 80).trim();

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

// changedOf returns { path, name } of each page of paths, as namedPages names it, and { path, name,
// why } of each { page, why } of without, the pages that no picture can show.
const changedOf = (paths, without) => namedPages([...paths, ...without.map((one) => one.page)])
  .map((one, at) => (at < paths.length ? one : { ...one, why: without[at - paths.length].why }));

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

// reasonOf returns why a page has no picture, for a person, from { status, outside, action }, what
// lib/capture.cjs has in refused for it: action is the action that failed on the way there.
const reasonOf = ({ status, outside, action }) => (status ? `the page showed an error (${status})`
  : outside ? 'the page left the app'
    : action ? `a ${action === 'click' ? 'click' : 'step'} on the way there failed`
      : 'the page did not load');

// unseenLine returns the line on pages, { words, why } of each page that lacks a picture: words is
// what lacking returned for it, and why the reason, when the run knows it. With a reason, each page
// has a sentence of its own.
const unseenLine = (pages) => (pages.some((one) => one.why)
  ? [`Nobody looked at the layout of ${pages.length === 1 ? 'this page' : 'these pages'}.`,
    ...pages.map(({ words, why }) => `${words}: ${why || 'no picture'}.`)].join(' ')
  : `Nobody looked at the layout of ${listed(pages.map((one) => one.words))}: the run has no ` +
    `picture of ${pages.length === 1 ? 'it' : 'them'}.`);

module.exports = { PAGE_PICTURE, PAGES_NAME, changedOf, lacking, listed, namedPages, pictureFile,
  plainName, reasonOf, unseenLine };
