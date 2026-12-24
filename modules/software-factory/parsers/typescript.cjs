// The parser plugin of TypeScript and JavaScript, with the typescript package: the dump of a .ts,
// .mts, .cts, .tsx, .js, .mjs, .cjs or .jsx file in each mode of the proofs (lib/parse-dump.cjs
// of running-a-software-workflow runs it). In text mode a string is masked only when it sits
// itself in a display position: JSX text, an attribute or a prop that the data lists, or the
// text argument of a call of the table javascript, which this plugin claims in kind_data of
// short-path.json (lib/display-positions.cjs).
'use strict';

const { SUPPRESSION, lookOf } = require('./lib/look.cjs');

// The elements whose content is code or a hint for a browser, never text for a person: their text
// children are compared as code. The elements whose attributes select a style sheet group
// (<link title> and <style title> name a group), so that no attribute of them is text.
const CODE_CONTENT_TAGS = new Set(['script', 'style', 'noscript']);
const NO_TEXT_ATTRIBUTE_TAGS = new Set(['link', 'style']);
const CSS_TAG = new RegExp('^(?:css|keyframes|createGlobalStyle|injectGlobal|' +
  'styled(?:\\.[A-Za-z0-9_]+|\\([^)]*\\))(?:\\.attrs\\([^)]*\\))?)$');

// The comment text that a tool reads, as the first trial of this proof listed them.
const DIRECTIVE = new RegExp([
  '@ts-', '@vitest-', '@jest-', '<reference', '<amd-module', '<amd-dependency', '@jsx',
  '__pure__', '__no_side_effects__', '__inline__', '__noinline__', '__key__',
  'webpack', '@vite-ignore', 'sourcemappingurl', 'sourceurl', '@flow', '@noflow',
  'eslint', 'prettier-ignore', 'biome-ignore', 'deno-lint-ignore', 'dprint-ignore',
  'istanbul', String.raw`c8\s+ignore`, String.raw`v8\s+ignore`,
  String.raw`^/\*\s*(globals?|exported)\b`, SUPPRESSION,
].join('|'), 'iu');

// dump returns the lines of the dump of text, a file of the variant language, in mode, with
// data the entry of the kind of mode in kind_data.
async function dump({ text, variant: language, mode, data, load, fail, helpers }) {
  const out = [];
  const isPlain = mode === 'text' ? helpers.plainBy(data.deny) : () => false;
  const JS_CALLS = data.javascript;
  const ATTRIBUTES = new Set(mode === 'text' ? data.attributes : []);
  const PROPS = new Set(mode === 'text' ? data.props : []);
  const { GROUPS, declaration, classesLine, cssLines } = lookOf(mode === 'look' ? data : {});
  const ts = await load('typescript');
  const K = ts.SyntaxKind;
  const scripts = { ts: ts.ScriptKind.TS, tsx: ts.ScriptKind.TSX, js: ts.ScriptKind.JS,
    jsx: ts.ScriptKind.JSX };
  const sf = ts.createSourceFile(`f.${language}`, text, ts.ScriptTarget.Latest, true,
    scripts[language]);
  if (sf.parseDiagnostics.length) {
    fail(ts.flattenDiagnosticMessageText(sf.parseDiagnostics[0].messageText, ' '));
  }
  const shebang = ts.getShebang(text);
  if (shebang) out.push(`SHEBANG ${shebang}`);

  // In .js and .jsx files, tsc with checkJs reads JSDoc tags as types and modifiers. Each /**
  // comment is parsed alone, and its tags are compared without their prose.
  const jsFile = language === 'js' || language === 'jsx';
  const PROSE = new Set([K.JSDocText, K.JSDocLink, K.JSDocLinkCode, K.JSDocLinkPlain]);
  function jsdocTags(comment) {
    const parsed = ts.parseIsolatedJSDocComment(comment);
    if (!parsed || !parsed.jsDoc) return [];
    const lines = [];
    (function visit(node, depth) {
      if (PROSE.has(node.kind)) return;
      const kids = [];
      ts.forEachChild(node, (kid) => { kids.push(kid); });
      let line = ' '.repeat(depth) + K[node.kind];
      if (!kids.length) line += ` ${JSON.stringify(comment.slice(node.pos, node.end).trim())}`;
      lines.push(line);
      kids.forEach((kid) => visit(kid, depth + 1));
    }(parsed.jsDoc, 0));
    return lines.length > 1 ? lines : [];
  }

  const commentRanges = [];
  const maskRanges = [];
  const seen = new Set();
  function comments(token) {
    const ranges = (ts.getLeadingCommentRanges(text, token.pos) || [])
      .concat(ts.getTrailingCommentRanges(text, token.end) || []);
    for (const range of ranges) {
      if (seen.has(range.pos)) continue;
      seen.add(range.pos);
      const comment = text.slice(range.pos, range.end);
      if (mode !== 'comment') {
        out.push(`COMMENT ${JSON.stringify(comment)}`);
      } else {
        if (DIRECTIVE.test(comment)) out.push(`DIRECTIVE ${JSON.stringify(comment)}`);
        else commentRanges.push([range.pos, range.end]);
        if (jsFile && comment.startsWith('/**')) {
          for (const line of jsdocTags(comment)) out.push(`JSDOC ${line}`);
        }
      }
    }
  }

  // sweep reads the comments of every token below node, for a subtree that the dump replaces.
  function sweep(node) {
    const kids = node.getChildren(sf);
    if (!kids.length) comments(node);
    kids.forEach(sweep);
  }

  // cookJsxText applies the JSX rule for white space to one text.
  function cookJsxText(value) {
    const lines = value.split(/\r\n|\n|\r/);
    let last = -1;
    lines.forEach((line, at) => { if (/[^ \t]/.test(line)) last = at; });
    let cooked = '';
    lines.forEach((line, at) => {
      let piece = line.replace(/\t/g, ' ');
      if (at !== 0) piece = piece.replace(/^[ ]+/, '');
      if (at !== lines.length - 1) piece = piece.replace(/[ ]+$/, '');
      if (piece) cooked += at !== last ? `${piece} ` : piece;
    });
    return cooked;
  }

  const attributeName = (attribute) => attribute.name.getText(sf);

  // dotted returns the name of a callee written as names joined by dots, such as console.log,
  // or null for any other callee.
  function dotted(node) {
    if (node.kind === K.Identifier) return node.text;
    if (node.kind === K.PropertyAccessExpression) {
      const base = dotted(node.expression);
      return base === null ? null : `${base}.${node.name.text}`;
    }
    return null;
  }

  // isComponent reports whether the tag of a JSX element names a component: a name that starts
  // with a capital letter, or a member such as Menu.Item.
  const isComponent = (tag) => /^[A-Z]/.test(tag) || tag.includes('.');

  // attributeShows reports whether the value of a JSX attribute is text: the name is one of the
  // attributes, or one of the props when the element is a component.
  function attributeShows(attribute) {
    const name = attributeName(attribute);
    const tag = attribute.parent.parent.tagName.getText(sf);
    if (NO_TEXT_ATTRIBUTE_TAGS.has(tag)) return false;
    return ATTRIBUTES.has(name) || (PROPS.has(name) && isComponent(tag));
  }

  // showsChildren reports whether the text children of a JSX element or fragment are text for a
  // person: no for <script>, <style> and <noscript>.
  const showsChildren = (element) => element.kind !== K.JsxElement ||
    !CODE_CONTENT_TAGS.has(element.openingElement.tagName.getText(sf));

  // atArgument reports whether node is the argument of call that table lists for the callee:
  // the argument itself, with no spread before it.
  function atArgument(node, call, table) {
    const name = dotted(call.expression);
    const index = name === null ? null : helpers.argumentOf(table, name);
    if (index === null) return false;
    const list = call.arguments;
    return list[index] === node && !list.slice(0, index + 1).some((one) => one.kind === K.SpreadElement);
  }

  // raisesError reports whether a call or a new expression makes an error, as Python's raise does:
  // new X(...), or throw X(...), with a bare name as the callee. A call anywhere else, a method
  // (x.Error(...)), a member class (new net.Error(...)) and a decorator are code.
  const raisesError = (call) => call.expression.kind === K.Identifier &&
    (call.kind === K.NewExpression || call.parent.kind === K.ThrowStatement);

  // displayText reports whether a string, or a template with no substitution, is a text for a
  // person: it is itself, with nothing around it, the value of an attribute or a prop of
  // the data, a child of a JSX element, or the argument that the data lists of an output call,
  // an error constructor or a translation call. A string bound to a name first, a concatenation, a
  // template with a substitution, a key and the rest are code. The deny list applies too: a
  // string with a link, markup, a template, SQL, shell syntax or a path is code
  // (lib/text-deny.cjs).
  function displayText(node) {
    if (!isPlain(node.text)) return false;
    const parent = node.parent;
    switch (parent.kind) {
      case K.JsxAttribute:
        return parent.initializer === node && attributeShows(parent);
      case K.JsxExpression: {
        const holder = parent.parent;
        if (holder.kind === K.JsxAttribute) return attributeShows(holder);
        return (holder.kind === K.JsxElement || holder.kind === K.JsxFragment) &&
          showsChildren(holder);
      }
      case K.CallExpression: case K.NewExpression:
        return (raisesError(parent) && atArgument(node, parent, JS_CALLS.error_calls)) ||
          (parent.kind === K.CallExpression && (atArgument(node, parent, JS_CALLS.output_calls) ||
            atArgument(node, parent, JS_CALLS.i18n_calls)));
      default:
        return false;
    }
  }

  const MASKED = new Set([K.StringLiteral, K.NoSubstitutionTemplateLiteral]);

  const kebab = (name) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

  // literalValue returns the value of a literal as text, or null for any other node.
  function literalValue(node) {
    if (node.kind === K.StringLiteral || node.kind === K.NoSubstitutionTemplateLiteral) {
      return node.text;
    }
    if (node.kind === K.NumericLiteral) return node.text;
    if (node.kind === K.PrefixUnaryExpression && node.operator === K.MinusToken &&
      node.operand.kind === K.NumericLiteral) {
      return `-${node.operand.text}`;
    }
    return null;
  }

  // lookNode dumps a node of a look value and returns true, or returns false for a node that
  // is none.
  function lookNode(node, depth) {
    const ind = ' '.repeat(depth);
    if (node.kind === K.JsxAttribute && ['className', 'class'].includes(attributeName(node))) {
      const init = node.initializer;
      const value = init && (init.kind === K.StringLiteral ? init
        : init.kind === K.JsxExpression && init.expression &&
          [K.StringLiteral, K.NoSubstitutionTemplateLiteral].includes(init.expression.kind)
          ? init.expression : null);
      if (value) {
        out.push(`${ind}JsxAttribute ${JSON.stringify(attributeName(node))} ${classesLine(value.text)}`);
        maskRanges.push([value.getStart(sf), value.end]);
        sweep(node);
        return true;
      }
    }
    if (node.kind === K.PropertyAssignment && [K.Identifier, K.StringLiteral].includes(node.name.kind)) {
      const prop = kebab(node.name.text);
      const value = literalValue(node.initializer);
      if (GROUPS.has(prop) && value !== null) {
        out.push(`${ind}PropertyAssignment ${declaration(prop, value, false)}`);
        if (/<[a-z]+>/.test(declaration(prop, value, false))) {
          maskRanges.push([node.initializer.getStart(sf), node.initializer.end]);
        }
        sweep(node);
        return true;
      }
    }
    return false;
  }

  // The tagged templates of CSS with no substitution are parsed as CSS in a look dump: the
  // lines of each are made first, with the lines of its tag.
  const postcss = mode === 'look' ? await load('postcss') : null;
  const templates = new Map();
  if (mode === 'look') {
    (function find(node) {
      if (node.kind === K.TaggedTemplateExpression &&
        node.template.kind === K.NoSubstitutionTemplateLiteral &&
        CSS_TAG.test(node.tag.getText(sf).replace(/\s+/g, ''))) {
        try {
          const found = [];
          const lines = cssLines(postcss, node.template.text, 1, found,
            node.template.getStart(sf) + 1);
          // The offsets are those of the cooked text, so a template with an escape has none.
          const exact = node.template.getText(sf).slice(1, -1) === node.template.text;
          if (exact) maskRanges.push(...found);
          templates.set(node, [`TaggedTemplateExpression ${JSON.stringify(node.tag.getText(sf))}`,
            ...lines]);
        } catch {
          // A template that is no CSS is code, and walk dumps it as such.
        }
      }
      ts.forEachChild(node, find);
    }(sf));
  }

  function walkJsxChildren(node, depth) {
    const shown = showsChildren(node);
    let buffer = '';
    let plain = true;
    const flush = () => {
      if (buffer) {
        const masked = mode === 'text' && plain;
        out.push(`${' '.repeat(depth)}JsxTextCooked ${masked ? 'STR' : JSON.stringify(buffer)}`);
      }
      buffer = '';
      plain = true;
    };
    for (const child of node.children) {
      if (child.kind === K.JsxText) {
        const cooked = cookJsxText(child.getText(sf));
        buffer += cooked;
        if (!shown || !isPlain(cooked)) plain = false;
        else if (mode === 'text') maskRanges.push([child.pos, child.end]);
        comments(child);
      } else if (child.kind === K.JsxExpression && !child.expression && !child.dotDotDotToken) {
        for (const token of child.getChildren(sf)) comments(token);
        if (mode === 'comment') commentRanges.push([child.getStart(sf), child.end]);
      } else {
        flush();
        walk(child, depth);
      }
    }
    flush();
  }

  function walk(node, depth) {
    if (node.kind >= K.FirstJSDocNode && node.kind <= K.LastJSDocNode) return;
    const ind = ' '.repeat(depth);
    if (templates.has(node)) {
      for (const line of templates.get(node)) out.push(ind + line);
      sweep(node);
      return;
    }
    if (mode === 'look' && lookNode(node, depth)) return;
    if (node.kind === K.JsxElement || node.kind === K.JsxFragment) {
      const isElement = node.kind === K.JsxElement;
      out.push(ind + K[node.kind]);
      walk(isElement ? node.openingElement : node.openingFragment, depth + 1);
      walkJsxChildren(node, depth + 1);
      walk(isElement ? node.closingElement : node.closingFragment, depth + 1);
      return;
    }
    const children = node.getChildren(sf);
    let line = ind + K[node.kind];
    if (node.flags & ts.NodeFlags.BlockScoped) line += ` flags=${node.flags & ts.NodeFlags.BlockScoped}`;
    if (children.length === 0) {
      const masked = mode === 'text' && MASKED.has(node.kind) && displayText(node);
      if (masked) maskRanges.push([node.getStart(sf), node.end]);
      line += masked ? ' STR' : ` ${JSON.stringify(node.getText(sf))}`;
      comments(node);
    }
    out.push(line);
    for (const child of children) walk(child, depth + 1);
  }

  walk(sf, 0);
  out.push(`LAYOUT ${JSON.stringify(helpers.layout(text, commentRanges, maskRanges))}`);
  return out;
}

module.exports = {
  id: 'typescript',
  extensions: { '.ts': 'ts', '.mts': 'ts', '.cts': 'ts', '.tsx': 'tsx', '.js': 'js', '.mjs': 'js',
    '.cjs': 'js', '.jsx': 'jsx' },
  modes: ['comment', 'text', 'look'],
  needs: { packages: { ts: ['typescript'], tsx: ['typescript'], js: ['typescript'],
    jsx: ['typescript'] } },
  kindData: { 'a text value in a code file': ['javascript'] },
  validate: (kind, key, value, helpers) => helpers.callTableForm(value),
  dump,
};
