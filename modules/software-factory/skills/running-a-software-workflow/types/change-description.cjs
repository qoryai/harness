// The check of the type change-description, which refuses each push: Qory Apiary writes the
// type from the change request, and takenIn of lib/build.cjs counts no version of a run.
'use strict';

module.exports = () => ({
  type: 'change-description',
  main: 'change-description.md',
  words: 'change description',
  reviewer: null,
  check(run) {
    run.did('writer');
    run.find('Push no change-description.\nQory Apiary writes it, and no run changes it.');
  },
});
