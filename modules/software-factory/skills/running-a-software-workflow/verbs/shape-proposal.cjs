// shape-proposal: prints what a run of Shape does with the proposal, as shapeProposal of
// lib/build.cjs finds it in index.json of the artifact folder. It exits 0 and changes nothing.
'use strict';

const LINES = { write: 'Write the proposal.', update: 'Update the proposal of Shape.',
  leave: 'Leave the proposal.' };

module.exports = (lib) => {
  const { Context, Missing, artifactFolder, shapeProposal } = lib;

  function run(io) {
    const context = new Context(artifactFolder(io), 'check', io.home);
    if (!context.index) {
      throw new Missing('Pull the artifacts, then run shape-proposal again.\nThe artifact ' +
        'folder has no index.json.');
    }
    io.print([], LINES[shapeProposal(context)]);
    return 0;
  }

  return {
    'shape-proposal': {
      usage: ['shape-proposal'],
      args: (io, flag) => (flag === undefined ? null : 'Give shape-proposal no argument.'),
      run,
    },
  };
};
