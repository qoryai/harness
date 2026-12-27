// The check of the standard type screenshot. An artifact page-<words> of Build has the pictures
// that film pages takes of one page: page-<words>-<width>.png at widths of PAGE_WIDTHS of
// lib/capture.cjs (lib/page-names.cjs). The artifact checks has the pictures that the locked
// checks took in Verify, ac-<N>-<n>.png for the nth picture of the criterion ac-<N>
// (lib/measured.cjs).
'use strict';

const { PAGE_WIDTHS, SCREENSHOT_MOST_FILES } = require('../lib/capture.cjs');
const { PICTURE } = require('../lib/measured.cjs');
const { PAGE_PICTURE } = require('../lib/page-names.cjs');

module.exports = () => {
  function screenshot(run, files) {
    const names = [...files.keys()];
    const pages = names.length && names.every((name) => PAGE_PICTURE.test(name));
    run.did(pages ? 'pages' : 'files');
    if (pages || (names.length && names.every((name) => PICTURE.test(name)))) {
      const odd = pages && names.find((name) =>
        !PAGE_WIDTHS.includes(Number(PAGE_PICTURE.exec(name)[1])));
      if (odd) {
        run.find(`Remove ${odd}: film pages takes pictures ${PAGE_WIDTHS.join(', ')} px wide.`);
      }
      if (names.length > SCREENSHOT_MOST_FILES) {
        run.find(`Give the screenshot version at most ${SCREENSHOT_MOST_FILES} pictures of ` +
          `${pages ? 'pages' : 'checks'}.\nThe version has ${names.length}.`);
      }
      return;
    }
    run.find(names.length ? 'Give the screenshot version the pictures of pages or of checks ' +
      'alone.\nIt has pictures of both.' : 'Add the pictures of pages or of checks.');
  }

  return {
    type: 'screenshot',
    main: 'page-<words>-<width>.png',
    words: 'screenshots',
    reviewer: null,
    mainOptional: true,
    allowed: (name) => PAGE_PICTURE.test(name) || PICTURE.test(name),
    binary: () => true,
    // The pictures of pages and those of checks are two artifacts, so end takes none of them at
    // the top of the artifact folder as a draft of this type.
    draft: () => false,
    check: screenshot,
  };
};
