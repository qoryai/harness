// The parser plugin of every language with a grammar, with the web-tree-sitter package: the dump
// of a file in comment mode. qory's grammars.json has the languages, their extensions and the
// types of their comments (lib/proof-parsers.cjs of running-a-software-workflow), so a grammar
// that qory adds needs no change here. RULES has a language only for the comments that its
// tools read. A comment that may change a build, a test or the result of a tool is a directive.
// The dump has a line BREAK where a line break separates two tokens, because a comment with a
// line break ends a statement in Go, Kotlin and Swift.
'use strict';

const fs = require('node:fs');

const { SUPPRESSION } = require('./lib/look.cjs');

// The directives of every language.
const GENERAL = [new RegExp(SUPPRESSION, 'iu'), /^#!/, /lint\b/i, /\bpragma\b/i,
  /clang-(?:format|tidy)/i, /\b(?:cspell|spell-?checker):/i, /\blang(?:uage)?\s*=/i, /_EXCL_/,
  /spdx-/i, /@generated\b/i, /\bdo\s+not\s+edit\b/i, /renovate:/i, /x-release-please/i];

// The lines that jbang reads in a script in Java or Kotlin.
const JBANG = new RegExp(String.raw`^//(?:/usr/bin/env|(?:DEPS|REPOS|JAVA|KOTLIN|SOURCES|FILES|` +
  String.raw`MODULE|MAIN|[A-Z]+_OPTIONS)\b)`);
const FALL_THROUGH = /\bfall(?:s|ing)?[ -]?thr(?:ough|u)\b/i;

// The directives of one language:
// - comment: patterns for the text of one comment;
// - group: patterns for the text of a group, the comments with no code and no blank line between
//   them; each comment of a group that matches is a directive;
// - above: a pattern for the text after a group, whose comments are then directives;
// - docs: { file, comment }: in a file that matches file, a comment that matches comment.
const RULES = {
  csharp: { comment: [/<include\b/i, /<auto-?generated/i, /resharper/i, /stylecop|fxcop/i,
    /^\/\/css_/] },
  go: {
    // Such as //go:build, // +build, // +kubebuilder:, //export and swag's // @Param.
    comment: [/^\/\/[a-z0-9]+:[a-z0-9]/i, /^\/[/*]\s*\+[a-z]/i, /^\/[/*]line\s/,
      /^\/\/(?:export|extern|sys|sysnb)\s/, /^\/\/\s*@[a-z]/i, /\bDeprecated:/,
      /\bwant\s+["`]/],
    // The expected output of an Example test, and the annotations of go-swagger.
    group: [/^[ \t]*\/[/*]\s*(?:unordered\s+)?output:/im, /^[ \t/*]*swagger:[a-z]/im],
    // The C code of cgo.
    above: /^\s*(?:import\s*(?:\(\s*)?)?"C"/,
  },
  // javac translates \u before it reads comments, and reads the tag @deprecated.
  java: { comment: [/\\u/, /@deprecated\b/, JBANG, FALL_THROUGH, /checkstyle|\bCSO(?:FF|N)\b/i,
    /NOPMD|CPD-O(?:FF|N)/, /\$NON-NLS/, /spotless:/i, /^\/[/*]@/] },
  kotlin: { comment: [JBANG, /detekt/i, /spotless:/i] },
  // Each tag counts, as in @dataProvider, @ORM\Column( and @phpstan-var: PHPUnit, PHPStan and
  // the frameworks read them. WordPress reads the header with the name.
  php: { comment: [/(?:^|[\s*/#])@[a-z\\]/i, /phpcs:/i, FALL_THROUGH, /\bno\s+break\b/i,
    /^[ \t/*#]*(?:plugin|theme|template)\s+name:/im, /translators:/i] },
  ruby: { comment: [/coding\s*[:=]/i, /-\*-/, /^#:|@rbs\b/, /:nocov:|:reek:/, new RegExp(
    String.raw`^#\s*(?:frozen[_-]string[_-]literal|warn[_-]indent|warn[_-]past[_-]scope|` +
    String.raw`shareable[_-]constant[_-]value|typed)\s*:`, 'i')] },
  rust: {
    comment: [/^\/\/(?:\[[^\]]*\])?[@~]/, /\bSAFETY:/i, /clippy|cbindgen/i],
    // A doc comment with a code block, fenced or indented, is a test.
    group: [/^[ \t]*\/\/[/!][ \t]*(?:`{3}|~{3})/m, /^[ \t]*\/\/[/!] {5,}\S/m,
      /^[ \t]*\/\*[*!][^]*(?:`{3}|~{3}|^[ \t]*\* {5,}\S)/m],
    // The macros of these crates read doc comments, such as clap for the text of --help.
    docs: { file: new RegExp(String.raw`\b(?:clap|structopt|argh|bpaf|gumdrop|displaydoc|` +
      String.raw`schemars|utoipa|poem_openapi|async_graphql|juniper|pyo3|napi|uniffi|` +
      String.raw`wasm_bindgen|ts_rs|specta|rmcp)\b`),
    comment: /^\/(?:\/\/(?!\/)|\/!|\*[*!])/ },
  },
  swift: { comment: [/swift-tools-version/i, /swift-?format/i, /sourcery:/i, /@mockable\b/] },
};

// The most characters after a group that the pattern above reads.
const ABOVE = 200;

// leaves returns the tokens and the comments of tree in order, each { type, start, end } with
// comment true for a node of a type of types. The offsets are those of a JavaScript string, and
// a line break at the end of a node is no part of it. A cursor walks the tree, so its depth has
// no limit. A node that does not fit the grammar calls fail with its line.
function leaves(tree, text, types, fail) {
  const out = [];
  const cursor = tree.walk();
  for (;;) {
    const type = cursor.nodeType;
    if (type === 'ERROR' || cursor.nodeIsMissing) {
      fail(`line ${cursor.startPosition.row + 1} does not fit the grammar`);
    }
    const comment = types.has(type);
    if (comment || !cursor.gotoFirstChild()) {
      const start = cursor.startIndex;
      let end = cursor.endIndex;
      while (end > start && /[\r\n]/.test(text[end - 1])) end -= 1;
      out.push({ type, comment, start, end });
      while (!cursor.gotoNextSibling()) if (!cursor.gotoParent()) return out;
    }
  }
}

// groupOf returns the end of the group of comments that starts at list[from], as an index.
function groupOf(list, from, text) {
  let to = from + 1;
  while (to < list.length && list[to].comment &&
    text.slice(list[to - 1].end, list[to].start).split(/\r\n|\n|\r/).length <= 2) to += 1;
  return to;
}

// dump returns the lines of the dump of text, a file of the language variant, whose grammar is
// data.grammar.
async function dump({ text, variant, data, load, fail, helpers }) {
  const { Parser, Language } = await load('web-tree-sitter/web-tree-sitter.cjs');
  await Parser.init();
  const parser = new Parser();
  parser.setLanguage(await Language.load(fs.readFileSync(data.grammar.file)));
  const tree = parser.parse(text);
  const rules = Object.hasOwn(RULES, variant) ? RULES[variant] : {};
  const patterns = [...GENERAL, ...(rules.comment || []),
    ...(rules.docs && rules.docs.file.test(text) ? [rules.docs.comment] : [])];
  const list = leaves(tree, text, new Set(data.grammar.comment_types), fail);
  if (tree.rootNode.hasError) fail('it does not fit the grammar');
  const out = [];
  const left = [];
  const breaks = (start, end) => /[\r\n]/.test(text.slice(start, end));
  let last = null;
  for (let at = 0; at < list.length;) {
    if (!list[at].comment) {
      const { type, start, end } = list[at];
      if (last !== null && breaks(last, start)) out.push('BREAK');
      out.push(`TOKEN ${type} ${JSON.stringify(text.slice(start, end))}`);
      last = end;
      at += 1;
      continue;
    }
    const to = groupOf(list, at, text);
    const { start: from } = list[at];
    const { end: until } = list[to - 1];
    const whole = (rules.group || []).some((one) => one.test(text.slice(from, until))) ||
      Boolean(rules.above && rules.above.test(text.slice(until, until + ABOVE)));
    for (const { start, end } of list.slice(at, to)) {
      const comment = text.slice(start, end);
      if (!whole && !patterns.some((one) => one.test(comment))) {
        left.push([start, end]);
        continue;
      }
      // A shebang and other directives count only at the top, so the first two lines have their
      // number.
      const line = text.slice(0, start).split(/\r\n|\n|\r/, 3).length;
      out.push(`DIRECTIVE ${line < 3 ? `line ${line} ` : ''}${JSON.stringify(comment)}`);
    }
    at = to;
  }
  out.push(`LAYOUT ${JSON.stringify(helpers.layout(text, left))}`);
  return out;
}

module.exports = {
  id: 'lexer',
  extensions: {},
  modes: ['comment'],
  needs: { grammars: ['web-tree-sitter'] },
  kindData: {},
  validate: () => null,
  dump,
};
