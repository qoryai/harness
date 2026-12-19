// The parser plugin of CSS and SCSS, with the postcss and postcss-scss packages: the dump of a
// .css or .scss file in look mode, with each look value masked (lib/look.cjs; lib/parse-dump.cjs
// of running-a-software-workflow runs it).
'use strict';

const { lookOf } = require('./lib/look.cjs');

// dump returns the lines of the dump of text, a file of the variant language, with data the
// entry of the kind "a look-only change".
async function dump({ text, variant: language, data, load, fail, helpers }) {
  const out = [];
  const { cssLines } = lookOf(data);
  const postcss = await load('postcss');
  const syntax = language === 'scss' ? await load('postcss-scss') : postcss;
  try {
    const ranges = [];
    out.push(...cssLines(syntax, text, 0, ranges));
    out.push(`LAYOUT ${JSON.stringify(helpers.layout(text, [], ranges))}`);
  } catch (error) {
    fail(error.reason || error.message);
  }
  return out;
}

module.exports = {
  id: 'css',
  extensions: { '.css': 'css', '.scss': 'scss' },
  modes: ['look'],
  needs: { packages: { css: ['postcss'], scss: ['postcss', 'postcss-scss'] } },
  kindData: {},
  validate: () => null,
  dump,
};
