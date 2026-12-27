// The check of the standard type screenshot. The artifact pages of the fast track has the
// pictures that film pages takes: pages-<N>-<width>.png for the Nth page, at each width of
// PAGE_WIDTHS of lib/capture.cjs, for at most MOST_PAGES pages, so that the version fits the
// file limit of the type. The artifact checks has the pictures that the locked checks took in
// Verify, ac-<N>-<n>.png for the nth picture of the criterion ac-<N> (lib/measured.cjs).
'use strict';

const { MOST_PAGES, PAGE_WIDTHS, SCREENSHOT_MOST_FILES } = require('../lib/capture.cjs');
const { PICTURE } = require('../lib/measured.cjs');

module.exports = () => {
  const PAGE = /^pages-([1-9][0-9]?)-([1-9][0-9]{1,3})\.png$/;

  // pages finds, in a version of the pictures of pages, a width that film pages does not take,
  // a page past MOST_PAGES, and a page from 1 to the highest number that lacks a picture at a
  // width.
  function pages(run, names) {
    run.did('pages');
    const found = names.map((name) => PAGE.exec(name));
    const odd = found.find((one) => !PAGE_WIDTHS.includes(Number(one[2])));
    if (odd) {
      run.find(`Remove ${odd[0]}: film pages takes pictures ${PAGE_WIDTHS.join(', ')} px wide.`);
      return;
    }
    const count = Math.max(...found.map((one) => Number(one[1])));
    if (count > MOST_PAGES) {
      run.find(`Give the screenshot version the pictures of at most ${MOST_PAGES} pages.\nA ` +
        `version has at most ${SCREENSHOT_MOST_FILES} files, and each page has ` +
        `${PAGE_WIDTHS.length} pictures. The version has page ${count}.`);
      return;
    }
    for (let page = 1; page <= count; page += 1) {
      for (const width of PAGE_WIDTHS) {
        if (!names.includes(`pages-${page}-${width}.png`)) {
          run.find(`Add pages-${page}-${width}.png, the picture of page ${page} at ${width} px.`);
        }
      }
    }
  }

  function screenshot(run, files) {
    const names = [...files.keys()];
    if (names.length && names.every((name) => PAGE.test(name))) {
      pages(run, names);
      return;
    }
    if (names.length && names.every((name) => PICTURE.test(name))) {
      run.did('files');
      if (names.length > SCREENSHOT_MOST_FILES) {
        run.find(`Give the screenshot version at most ${SCREENSHOT_MOST_FILES} pictures of ` +
          `checks.\nThe version has ${names.length}.`);
      }
      return;
    }
    run.did('files');
    run.find(names.length ? 'Give the screenshot version the pictures of pages or of checks ' +
      'alone.\nIt has pictures of both.' : 'Add the pictures of pages or of checks.');
  }

  return {
    type: 'screenshot',
    main: 'pages-<N>-<width>.png',
    words: 'screenshots',
    reviewer: null,
    mainOptional: true,
    allowed: (name) => PAGE.test(name) || PICTURE.test(name),
    binary: () => true,
    // The pictures of pages and those of checks are two artifacts, so end takes none of them at
    // the top of the artifact folder as a draft of this type.
    draft: () => false,
    check: screenshot,
  };
};
