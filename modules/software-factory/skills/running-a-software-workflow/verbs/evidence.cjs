// evidence: prints where the files are that prove the rows of the verification, for the
// verification reviewer, one line for each file: the demo evidence of each scenario, as
// evidenceFiles of lib/demo-evidence.cjs selects it, then each picture that a locked check
// took, with its criterion, as pictureFiles of lib/measured.cjs selects them. A long picture
// has a line for each of its parts (lib/picture-parts.cjs). The files are in the pulled
// artifact folder, because qory.start_artifacts has only versions that a gate approved, and
// what Verify pushes is approved at its gate. The last line has the folder of the pictures of
// the pages that Build took, from qory.start_artifacts, when it has them. The commit is that
// of the review session. It prints no count and cuts no line, as the session passes the lines
// on unchanged.
'use strict';

const path = require('node:path');

const { partsOf, readable } = require('../lib/picture-parts.cjs');

const NONE = 'no demo evidence of this commit';

module.exports = (lib) => {
  const { Context, Missing, artifactFolder, cleanLine, evidenceFiles, isObject } = lib;
  const starts = require('../lib/start.cjs')(lib);
  const { pictureFiles } = require('../lib/measured.cjs')(lib);

  // reviewCommit returns the commit of the review session that inputs.json of the harness home
  // has.
  function reviewCommit(io) {
    const { review_session: session } = starts.homeQory(io, 'evidence') || {};
    if (!isObject(session) || typeof session.commit !== 'string' || !session.commit) {
      throw new Missing('Run evidence in a review session of qory.',
        ['inputs.json has no qory.review_session.commit.']);
    }
    return session.commit;
  }

  // pagesOf returns the folder of the newest pictures of the changed pages that counts in the
  // artifacts of the start of the run, or null for none.
  function pagesOf(io, root) {
    const { start_artifacts: start } = starts.homeQory(io, 'evidence');
    const context = new Context(root, 'check', io.home, start || root);
    const number = context.counted('screenshot', 'pages');
    return number && path.join(context.store, 'screenshot', 'pages', `v${number}`);
  }

  function run(io) {
    const commit = reviewCommit(io);
    const root = artifactFolder(io);
    const context = new Context(root, 'check', io.home);
    const files = [...evidenceFiles(context, commit), ...pictureFiles(context, commit)
      .flatMap(({ name, file }) => partsOf(root, file).map((part) => ({ name, file: part })))];
    const lines = files.map(({ name, file }) => cleanLine(`- ${name}: ${file || NONE}`));
    io.out.write(lines.length ? `${['Evidence of this commit:', ...lines].join('\n')}\n`
      : 'Evidence of this commit: none.\n');
    const pages = pagesOf(io, root);
    if (pages) io.out.write(`Pictures of the changed pages: ${readable(root, pages)}\n`);
    return 0;
  }

  return {
    evidence: {
      usage: ['evidence'],
      args: (io, flag) => (flag === undefined ? null : 'Give evidence no argument.'),
      run,
    },
  };
};
