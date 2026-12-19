// The parser plugin of SQL (PostgreSQL), with the libpg-query package: the dump of a .sql file
// in comment mode, the parse tree and the tokens without the comments that no tool reads
// (lib/parse-dump.cjs of running-a-software-workflow runs it).
'use strict';

const { SUPPRESSION } = require('./lib/look.cjs');

const SQL_DIRECTIVE = new RegExp([
  String.raw`^/\*\s*[+!]`, String.raw`\+goose`, String.raw`\+migrate`, 'migrate:', 'flyway',
  'liquibase', 'changeset', 'rollback', 'precondition', 'atlas:', 'sqlfluff', 'noqa',
  String.raw`^(--|/\*)\s*name\s*:`, SUPPRESSION,
].join('|'), 'iu');

// dump returns the lines of the dump of source, the bytes of a file, and text, its UTF-8 text.
async function dump({ text, source, mode, load, fail, helpers }) {
  const out = [];
  const pg = await load('libpg-query');
  await pg.loadModule();
  let tree;
  let scan;
  try {
    tree = pg.parseSync(text);
    scan = pg.scanSync(text);
  } catch (error) {
    fail(error.message);
  }
  const strip = (key, value) => {
    if (/location$|^stmt_len$/.test(key)) return undefined;
    if (mode === 'text' && key === 'A_Const' && value && value.sval) {
      return { ...value, sval: { sval: 'STR' } };
    }
    return value;
  };
  out.push(`TREE ${JSON.stringify(tree, strip, 1)}`);
  // The offsets of the tokens are bytes, so the layout reads the text one byte to a character.
  const bytes = source.toString('latin1');
  const commentRanges = [];
  const maskRanges = [];
  for (const token of scan.tokens) {
    const comment = token.tokenName === 'C_COMMENT' || token.tokenName === 'SQL_COMMENT';
    if (!comment) {
      const masked = mode === 'text' && ['SCONST', 'USCONST'].includes(token.tokenName);
      if (masked) maskRanges.push([token.start, token.end]);
      out.push(`TOKEN ${JSON.stringify(masked ? 'STR' : token.text)}`);
    } else if (mode !== 'comment') {
      out.push(`COMMENT ${JSON.stringify(token.text)}`);
    } else if (SQL_DIRECTIVE.test(token.text)) {
      out.push(`DIRECTIVE ${JSON.stringify(token.text)}`);
    } else {
      commentRanges.push([token.start, token.end]);
    }
  }
  out.push(`LAYOUT ${JSON.stringify(helpers.layout(bytes, commentRanges, maskRanges))}`);
  return out;
}

module.exports = {
  id: 'sql',
  extensions: { '.sql': 'sql' },
  modes: ['comment'],
  needs: { packages: { sql: ['libpg-query'] } },
  kindData: {},
  validate: () => null,
  dump,
};
