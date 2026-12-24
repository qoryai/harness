// The parser plugin of every language with a grammar, with the web-tree-sitter package: the dump
// of a file in comment mode. qory's grammars.json has the languages, their extensions and the
// types of their comments (lib/proof-parsers.cjs of running-a-software-workflow), so a grammar
// that qory adds needs no change here when the comments of its language start with //, /* or #.
// RULES has a language only for the comments that its tools read. A comment is left out of the
// dump only when its text shows where it starts and ends and no known tool reads it. Each other
// comment is a directive.
// The dump has a line BREAK where a line break separates two tokens, because a comment with a
// line break ends a statement in Go, Kotlin and Swift.
'use strict';

const fs = require('node:fs');

const { SUPPRESSION } = require('./lib/look.cjs');

// The directives of every language.
const GENERAL = [new RegExp(SUPPRESSION, 'iu'), /^#!/, /lint\b/i, /clang-(?:format|tidy)/i,
  /\b(?:cspell|spell-?checker):/i, /\blang(?:uage)?\s*=/i, /_EXCL_/, /spdx-/i, /@generated\b/i,
  /\bdo\s+not\s+edit\b/i, /renovate:/i, /x-release-please/i, /\bANCHOR(?:_END)?:/];

// The lines that jbang reads in a script in Java or Kotlin.
const JBANG = new RegExp(String.raw`^//(?:/usr/bin/env|(?:DEPS|REPOS|JAVA|KOTLIN|SOURCES|FILES|` +
  String.raw`MODULE|MAIN|[A-Z]+_OPTIONS)\b)`);
// The parts of the call and of the body of a Rust macro.
const MACRO = /^token_(?:tree|repetition)(?:_pattern)?$/;
const RUST_DOC = /^\/(?:\/\/(?!\/)|\/!|\*[*!])/;
const FALL_THROUGH = /\bfall(?:s|ing)?[ -]?thr(?:ough|u)\b/i;

// The directives of one language:
// - comment: patterns for the text of one comment;
// - group: patterns for the text of a group, the comments with no code and no blank line between
//   them; each comment of a group that matches is a directive;
// - before and after: a pattern for the text between the token before a group and the group, and
//   one for the text after it; the comments of a group that matches are directives;
// - docs: a list of { file, comment, parent }: in a file that matches file, a comment that
//   matches comment, and whose node has a parent of a type that matches parent;
// - tag: a pattern for the first tag of a comment. The directive is then the mark that opens the
//   comment and the text from the line of the tag on.
const RULES = {
  csharp: {
    comment: [/<include\b/i, /<auto-?generated/i, /resharper/i, /^\/\/css_/,
      /<(?:response|example)\b|\bexample=/i],
    // Swagger tools read each doc comment of an API controller.
    docs: [{ file: /\b(?:ApiController|ControllerBase)\b/, comment: /^\/(?:\/\/|\*\*)/ }],
  },
  go: {
    // Such as //go:build, // +build, // +kubebuilder:, //export and swag's // @Param.
    comment: [/^\/\/[a-z0-9-]+:[a-z0-9]/i, /^\/[/*]\s*\+[a-z]/i, /^\/[/*]line\s/,
      /^\/\/(?:export|extern|sys|sysnb)\s/, /^\/\/\s*@[a-z]/i, /\bDeprecated:/,
      /\bwant\s+["`]/],
    // The expected output of an Example test, the annotations of go-swagger and the values of
    // go-enum.
    group: [/^[ \t]*\/[/*]\s*(?:unordered\s+)?output:/im, /^[ \t/*]*swagger:[a-z]/im,
      /\bENUM\(/],
    // The generators of Kubernetes write the doc comments of types and fields to the API.
    docs: [{ file: /\+(?:kubebuilder|k8s):/, comment: /^/,
      parent: /^(?:source_file|\w+_declaration(?:_list)?|\w+_type)$/ }],
    // The C code of cgo.
    after: /^\s*(?:import\s*(?:\(\s*)?)?"C"/,
  },
  // javac translates \u before it reads comments, and reads the tag @deprecated. GWT reads the
  // code of a native method from a comment, and Error Prone the name of an argument.
  java: { comment: [/\\u/, /^\/\*-\{/, /@deprecated\b/, JBANG, FALL_THROUGH,
    /checkstyle|\bCSO(?:FF|N)\b/i, /NOPMD|CPD-O(?:FF|N)/, /\$NON-NLS/, /spotless:/i,
    /^\/[/*]@/, /^\/\*\s*\w+(?:\.{3})?\s*=\s*\*\/$/] },
  kotlin: { comment: [JBANG, /spotless:/i] },
  // WordPress reads the header of a plugin, a theme, a template or a block pattern.
  php: {
    comment: [/phpcs:/i, FALL_THROUGH, /\bno\s+break\b/i, /translators:/i,
      /^[ \t/*#]*(?:(?:plugin|theme|template)\s+name|title|slug):/im],
    // Each tag counts, as in @dataProvider, @ORM\Column( and @phpstan-var: PHPUnit, PHPStan and
    // the frameworks read them.
    tag: /(?<=^|[\s*/#])@[a-z\\]/i,
  },
  ruby: {
    comment: [/coding\s*[:=]/i, /-\*-/, /^#:|@rbs\b/, /:nocov:|:reek:/, /i18n-tasks-use\b/,
      /^#\s*@(?:type|implements|dynamic)\b/, new RegExp(
        String.raw`^#\s*(?:frozen[_-]string[_-]literal|warn[_-]indent|warn[_-]past[_-]scope|` +
        String.raw`shareable[_-]constant[_-]value|typed)\s*:`, 'i')],
    // A comment under a line that ends with a backslash ends the statement.
    before: /\\\r?\n[ \t]*$/,
  },
  rust: {
    comment: [/^\/\/(?:\[[^\]]*\])?[@~]/, /\bSAFETY:/i, /cbindgen:/i, /\bcargo-deps:/],
    // A doc comment with a code block, fenced or indented, is a test.
    group: [/^[ \t]*\/\/[/!].*(?:`{3}|~{3})/m, /^[ \t]*\/\/[/!](?: {5}| *\t)[ \t]*\S/m,
      /^[ \t]*\/\*[*!][^]*(?:`{3}|~{3}|^(?:[ \t]*\* | {0,3})(?: {4}| *\t)[ \t]*[^\s*])/m],
    // The macros of these crates read doc comments, such as clap for the text of --help, and
    // each macro can read those in its call.
    docs: [{ file: new RegExp(String.raw`\b(?:clap|structopt|argh|bpaf|gumdrop|displaydoc|` +
      String.raw`schemars|utoipa|poem_openapi|async_graphql|juniper|pyo3|napi|uniffi|` +
      String.raw`wasm_bindgen|ts_rs|specta|rmcp)\b|` +
      String.raw`\bderive\([^)]*\b(?:Parser|Subcommand|JsonSchema)\b`),
    comment: RUST_DOC }, { file: /^/, comment: RUST_DOC, parent: MACRO }],
  },
  swift: { comment: [/swift-tools-version/i, /swift-?format/i, /sourcery:/i, /@mockable\b/] },
};

// The most characters after a group that the pattern after reads.
const AFTER = 200;
// The line breaks of C#. Most other languages have only the first three.
const BREAKS = /\r\n|[\n\r\u0085\u2028\u2029]/;

// ended reports whether the text of a comment shows that it ends where its node ends, with next
// the text after it. The grammar and the compiler can disagree on the end, so a comment with
// any doubt is false:
// - a block comment holds no other mark that opens or closes one;
// - a line comment is one line, or lines that each start with ///, and ends its last line;
// - =begin ends at the first line that starts with =end.
// In C#, a line that starts with # can end a section of #if, also inside a comment.
function ended(comment, next, variant) {
  const lines = comment.split(BREAKS);
  const section = lines.slice(1).some((line) => /^[\s\u001a]*#/.test(line));
  if (variant === 'csharp' && section) return false;
  if (comment.startsWith('/*')) {
    return comment.indexOf('*/', 2) === comment.length - 2 && !comment.includes('/*', 2);
  }
  const php = variant === 'php';
  if (!/^(?:[\r\n]|$)/.test(next) && !(php && next.startsWith('?>'))) return false;
  if (/^(?:\/\/|#)/.test(comment)) {
    return !(php && comment.includes('?>')) &&
      (lines.length === 1 || lines.every((line) => /^\s*\/\/\//.test(line)));
  }
  return /^=begin[ \t\r\n\f\v]/.test(comment) &&
    /^\n=end(?:[ \t\f\v].*)?$/.test(comment.slice(comment.indexOf('\n=end')));
}

// leaves returns the tokens and the comments of tree in order, each { type, start, end }, and
// for a comment { comment: true, parent }, with parent the type of the node above it. A comment
// is a node of a type of types that is no text of a string or of a page, or data of PHP. The
// offsets are those of a JavaScript string, and a line break at the end of a node is no part of
// it. A cursor walks the tree, so its depth has no limit. A node that does not fit the grammar
// calls fail with its line.
function leaves(tree, text, types, fail) {
  const out = [];
  const cursor = tree.walk();
  let page = false;
  let data = false;
  for (;;) {
    const type = cursor.nodeType;
    if (type === 'ERROR' || cursor.nodeIsMissing) {
      fail(`line ${cursor.startPosition.row + 1} does not fit the grammar`);
    }
    const parent = types.has(type) ? (cursor.currentNode.parent || { type: '' }).type : null;
    if (parent !== null || !cursor.gotoFirstChild()) {
      const start = cursor.startIndex;
      let end = cursor.endIndex;
      while (end > start && /[\r\n]/.test(text[end - 1])) end -= 1;
      const comment = parent !== null && !data && !page && !/heredoc|string/.test(parent);
      out.push({ type, comment, parent, start, end });
      if (/^php_(?:end_)?tag$/.test(type)) page = type === 'php_end_tag';
      data = data || /^__halt_compiler$/i.test(text.slice(start, end));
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
  const patterns = [...GENERAL, ...(rules.comment || [])];
  const docs = (rules.docs || []).filter((one) => one.file.test(text));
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
      Boolean(rules.before && rules.before.test(text.slice(last || 0, from))) ||
      Boolean(rules.after && rules.after.test(text.slice(until, until + AFTER)));
    for (const { start, end, parent } of list.slice(at, to)) {
      let comment = text.slice(start, end);
      if (!whole && ended(comment, text.slice(end, end + 2), variant) &&
        !patterns.some((one) => one.test(comment)) &&
        !docs.some((one) => one.comment.test(comment) &&
          (!one.parent || one.parent.test(parent)))) {
        const tag = rules.tag ? comment.search(rules.tag) : -1;
        if (tag < 0) {
          left.push([start, end]);
          continue;
        }
        // The text before the tag on its line decides whether a tool reads the tag.
        const [mark] = /^(?:\/\*\*(?=\s)|\/\*|\/\/|#)/.exec(comment);
        const cut = Math.max(mark.length, comment.lastIndexOf('\n', tag) + 1,
          comment.lastIndexOf('\r', tag) + 1);
        left.push([start + mark.length, start + cut]);
        comment = mark + comment.slice(cut);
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
