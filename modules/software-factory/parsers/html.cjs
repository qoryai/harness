// The parser plugin of HTML, with the parse5 package: the dump of a .html or .htm file in each
// mode of the proofs (lib/parse-dump.cjs of running-a-software-workflow runs it). In text mode the
// text of a page and the value of an attribute that the data lists are masked, but never the text
// of <script> and <style> or an attribute of <link> and <style>.
'use strict';

const { SUPPRESSION, lookOf } = require('./lib/look.cjs');

// The elements whose attributes select a style sheet group (<link title> and <style title> name
// a group), so that no attribute of them is text.
const NO_TEXT_ATTRIBUTE_TAGS = new Set(['link', 'style']);

// A comment of HTML is code for a browser, a server or a build tool when it has a conditional
// marker, a server tag (PHP, ESI, SSI), a CDATA section, template syntax, or a suppression.
const HTML_DIRECTIVE = new RegExp([String.raw`\[if\b`, String.raw`\[endif\]`, String.raw`^\s*#`, 'prettier-ignore',
  'htmlhint', String.raw`\bbuild:`, 'endbuild', String.raw`^\s*\/?ko\b`, String.raw`<\?`,
  String.raw`\?>`, String.raw`<!\[CDATA\[`, String.raw`\]\]>`, String.raw`<!--`, '-->', 'esi:',
  '<esi', String.raw`\{\{`, String.raw`\{%`, String.raw`\{#`, '<%', '%>', String.raw`\$\{`,
  SUPPRESSION].join('|'), 'iu');

// dump returns the lines of the dump of text, a file, in mode, with data the entry of the kind
// of mode in kind_data.
async function dump({ text, mode, data, load, helpers }) {
  const out = [];
  const isPlain = mode === 'text' ? helpers.plainBy(data.deny) : () => false;
  const HTML_ATTRIBUTES = new Set(mode === 'text'
    ? data.attributes.map((name) => name.toLowerCase()) : []);
  const { classesLine, cssLines } = lookOf(mode === 'look' ? data : {});
  const { parse } = await load('parse5');
  const postcss = mode === 'look' ? await load('postcss') : null;
  // Scripting off: <noscript> content is parsed as markup, as a browser without JS does.
  const doc = parse(text, { sourceCodeLocationInfo: true, scriptingEnabled: false });
  const cut = [];
  const maskRanges = [];

  // valueRange adds the range of the value of an attribute of the element to the masks.
  function maskValue(element, attr) {
    const where = element.sourceCodeLocation && element.sourceCodeLocation.attrs &&
      element.sourceCodeLocation.attrs[attr.name.toLowerCase()];
    if (!where) return;
    const equals = text.slice(where.startOffset, where.endOffset).indexOf('=');
    if (equals >= 0) maskRanges.push([where.startOffset + equals + 1, where.endOffset]);
  }

  function attribute(depth, element, attr) {
    const name = attr.name.toLowerCase();
    if (mode === 'text' && HTML_ATTRIBUTES.has(name) && isPlain(attr.value) &&
      !NO_TEXT_ATTRIBUTE_TAGS.has(element.tagName)) {
      maskValue(element, attr);
      return [attr.name, 'STR'];
    }
    if (mode === 'look' && name === 'class') {
      maskValue(element, attr);
      return [attr.name, classesLine(attr.value)];
    }
    if (mode === 'look' && name === 'style') {
      maskValue(element, attr);
      try {
        return [attr.name, cssLines(postcss, attr.value, 0).map((line) => line.trim()).join(' ')];
      } catch {
        // A style that is no CSS is compared as text.
      }
    }
    return [attr.name, attr.value];
  }

  function walk(node, depth) {
    const ind = ' '.repeat(depth);
    let buffer = null;
    const tag = node.tagName;
    const flush = () => {
      if (buffer !== null) {
        if (mode === 'look' && tag === 'style') {
          try {
            out.push(...cssLines(postcss, buffer, depth));
            buffer = null;
            return;
          } catch {
            // A style that is no CSS is compared as text.
          }
        }
        const raw = ['script', 'style'].includes(tag);
        out.push(`${ind}TEXT ${mode === 'text' && !raw && isPlain(buffer) ? 'STR'
          : JSON.stringify(buffer)}`);
      }
      buffer = null;
    };
    const kids = node.content ? node.content.childNodes : node.childNodes || [];
    for (const child of kids) {
      if (child.nodeName === '#comment') {
        // parse5 reads <?php ... ?>, <![CDATA[ ... ]]> and the like as comments, with no <!-- in
        // their data. The source decides: only a text that starts with <!-- is a comment.
        const where = child.sourceCodeLocation;
        const source = where ? text.slice(where.startOffset, where.endOffset) : child.data;
        const real = Boolean(where) && source.startsWith('<!--');
        if (mode !== 'comment') {
          flush();
          out.push(`${ind}COMMENT ${JSON.stringify(source)}`);
        } else if (!real || HTML_DIRECTIVE.test(child.data)) {
          flush();
          out.push(`${ind}DIRECTIVE ${JSON.stringify(source)}`);
        } else {
          cut.push([where.startOffset, where.endOffset]);
        }
      } else if (child.nodeName === '#text') {
        buffer = (buffer || '') + child.value;
        const raw = ['script', 'style'].includes(tag);
        if (child.sourceCodeLocation && ((mode === 'text' && !raw && isPlain(child.value)) ||
          (mode === 'look' && tag === 'style'))) {
          maskRanges.push([child.sourceCodeLocation.startOffset, child.sourceCodeLocation.endOffset]);
        }
      } else if (child.nodeName === '#documentType') {
        flush();
        out.push(`${ind}DOCTYPE ${JSON.stringify([child.name, child.publicId, child.systemId])}`);
      } else {
        flush();
        const attrs = child.attrs.map((attr) => [attr.namespace || '', attr.prefix || '',
          ...attribute(depth, child, attr)]);
        out.push(`${ind}ELEMENT ${JSON.stringify([child.namespaceURI, child.tagName, attrs])}`);
        walk(child, depth + 1);
      }
    }
    flush();
  }
  walk(doc, 0);

  if (mode === 'comment') {
    cut.sort((a, b) => a[0] - b[0]);
    let rest = '';
    let at = 0;
    for (const [start, end] of cut) {
      if (start < at) continue;
      rest += text.slice(at, start);
      at = end;
    }
    rest += text.slice(at);
    out.push(`SOURCE WITHOUT COMMENTS ${JSON.stringify(rest)}`);
  }
  out.push(`LAYOUT ${JSON.stringify(helpers.layout(text, mode === 'comment' ? cut : [],
    maskRanges))}`);
  return out;
}

module.exports = {
  id: 'html',
  extensions: { '.html': 'html', '.htm': 'html' },
  modes: ['comment', 'text', 'look'],
  needs: { packages: { html: ['parse5'] } },
  kindData: {},
  validate: () => null,
  dump,
};
