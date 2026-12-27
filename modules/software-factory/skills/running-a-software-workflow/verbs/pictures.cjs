// pictures: prints the folder with the pictures of <folder>, a version of a screenshot
// artifact, for an agent that opens them. Each picture higher than 2,000 px is there in parts,
// as lib/picture-parts.cjs cuts them, in a folder under .notes/ of the artifact folder. With no
// such picture, or when none can be cut, it prints <folder>.
'use strict';

const path = require('node:path');

const { readable } = require('../lib/picture-parts.cjs');

module.exports = (lib) => {
  const { artifactFolder } = lib;

  function run(io, folder) {
    io.out.write(`${readable(artifactFolder(io), path.resolve(io.cwd, folder))}\n`);
    return 0;
  }

  return {
    pictures: {
      usage: ['pictures <folder>'],
      args: (io, folder, rest) => (folder && !folder.startsWith('-') && !rest.length ? null
        : 'Give pictures one folder.'),
      run,
    },
  };
};
