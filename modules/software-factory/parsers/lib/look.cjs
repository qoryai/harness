// The code that the parser plugins share: the words of a suppression comment, and the look
// values of the kind "a look-only change" in CSS, SCSS, CSS variables, CSS-in-JS and the classes
// of Tailwind, by the tables of its entry in kind_data of short-path.json. Layout, @font-face
// and anything that loads a file never mask.
'use strict';

// The words of a comment that a scanner or a linter reads as a suppression: the comment is code.
const SUPPRESSION = ['nosemgrep', 'nosec', 'nosonar', 'sonar', 'lgtm', 'codeql', 'gitleaks',
  String.raw`allowlist\s+secret`, String.raw`pragma:\s*allowlist`, String.raw`pyre-(?:ignore|fixme)`,
  'snyk', 'trufflehog', 'detect-secrets', 'bandit', 'noqa', 'tslint', 'jshint', 'jslint',
  'stylelint', 'rubocop', 'pylint', String.raw`type:\s*ignore`,
  // any word of suppression: a comment that turns a check off, a skip or an ignore is code
  String.raw`\b(?:ignor|skip|disabl|suppress|allowlist|nolint|noinspection|nosec|nocheck)\w*`,
  String.raw`formatter:\s*(?:off|on)`].join('|');

// lookOf returns { GROUPS, valueOk, declaration, classesLine, cssLines } for data, the entry
// of the kind "a look-only change": GROUPS maps a CSS property to its group, such as color.
function lookOf(data) {
  const GROUPS = new Map();
  for (const [group, names] of Object.entries(data.properties || {})) {
    for (const name of names) GROUPS.set(name, group);
  }
  const VARIABLE_WORDS = data.variable_words || {};
  const COLOR_VALUE = /^(?:#[0-9a-f]{3,8}|(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|transparent|currentcolor)$/i;

  // The functions that a look value may call: colours, numbers and lengths. Any other function,
  // such as url(), image(), image-set(), src(), element(), paint(), cross-fade() or a gradient,
  // can load a file or draw one.
  const VALUE_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab',
    'oklch', 'color', 'color-mix', 'light-dark', 'calc', 'min', 'max', 'clamp', 'var', 'abs',
    'sign', 'round', 'mod', 'rem', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'pow',
    'sqrt', 'hypot', 'log', 'exp']);

  // valueOk reports whether a value loads nothing and builds nothing: it has no escape, @import
  // or interpolation, and each function that it calls is one of VALUE_FUNCTIONS.
  function valueOk(value) {
    if (typeof value !== 'string' || value.trim() === '' || /\\|@import|#\{|\$\{/i.test(value)) {
      return false;
    }
    for (const call of value.matchAll(/([A-Za-z_-][\w-]*)\s*\(/g)) {
      if (!VALUE_FUNCTIONS.has(call[1].toLowerCase())) return false;
    }
    return true;
  }

  // variableGroup returns the group of a CSS variable or an SCSS variable by the first word of
  // its name, or colour for a colour value, or null.
  function variableGroup(name, value) {
    if (!valueOk(value)) return null;
    const word = name.replace(/^(--|\$|@)/, '').toLowerCase().split(/[-_]/)[0];
    if (Object.hasOwn(VARIABLE_WORDS, word)) return VARIABLE_WORDS[word];
    return COLOR_VALUE.test(value.trim()) ? 'color' : null;
  }

  // declaration returns the dump line of a declaration: its property and group when the value is a
  // look value, else the property and value.
  function declaration(prop, value, important) {
    const lower = prop.toLowerCase();
    let group = null;
    if (/^(--|\$)/.test(prop)) group = variableGroup(prop, value);
    else if (GROUPS.has(lower) && valueOk(value)) group = GROUPS.get(lower);
    const flag = important ? ' !important' : '';
    return group ? `DECL ${prop} <${group}>${flag}` : `DECL ${prop}: ${value}${flag}`;
  }

  // ---- Tailwind -----------------------------------------------------------------------------

  const TAILWIND = data.tailwind || { utilities: [] };

  // valuesOf returns the list of the values of a row of the table: the colours of the palette, the
  // named list of the table, or the list itself.
  function valuesOf(row) {
    if (row.values === 'colors') {
      const palette = [];
      for (const color of TAILWIND.colors || []) {
        for (const shade of TAILWIND.shades || []) palette.push(`${color}-${shade}`);
      }
      return [...palette, ...(TAILWIND.keywords || [])];
    }
    if (typeof row.values === 'string') return TAILWIND[row.values] || [];
    return row.values || [];
  }

  const CLASS_ROWS = (TAILWIND.utilities || []).map((row) => ({ row, values: new Set(valuesOf(row)) }));

  // classKey returns "tw:<variants>|<flags>|<property>" for a class of the table, else
  // "raw:<class>". A swap counts when both classes have the same key: the same variants, the same
  // property, and the same sign and importance.
  function classKey(token) {
    let rest = token;
    const variants = [];
    for (let depth = 0, from = 0, at = 0; at < token.length; at += 1) {
      if (token[at] === '[') depth += 1;
      else if (token[at] === ']') depth -= 1;
      else if (token[at] === ':' && depth === 0) {
        variants.push(token.slice(from, at));
        from = at + 1;
        rest = token.slice(from);
      }
    }
    let flags = '';
    if (rest.startsWith('!')) {
      flags += '!';
      rest = rest.slice(1);
    }
    if (rest.startsWith('-')) {
      flags += '-';
      rest = rest.slice(1);
    }
    if (/[\[\]()]/.test(rest)) return `raw:${token}`;
    for (const { row, values } of CLASS_ROWS) {
      let body = null;
      if (rest === row.prefix) body = '';
      else if (rest.startsWith(`${row.prefix}-`)) body = rest.slice(row.prefix.length + 1);
      if (body === null) continue;
      if (row.opacity && /\/(?:[0-9]{1,3})$/.test(body)) body = body.replace(/\/[0-9]{1,3}$/, '');
      if (values.has(body) && (!flags.includes('-') || row.negative)) {
        return `tw:${variants.join(':')}|${flags}|${row.property}`;
      }
    }
    return `raw:${token}`;
  }

  const classesLine = (value) => `CLASSES ${value.split(/\s+/).filter(Boolean).map(classKey).join(' ')}`;

  // ---- CSS and SCSS ---------------------------------------------------------------------------

  // cssWalk pushes the dump of the postcss node to sink, at depth. raw is true inside a rule that
  // never counts, such as @font-face.
  function cssWalk(node, depth, raw, sink, ranges, base) {
    const ind = ' '.repeat(depth);
    if (node.type === 'comment') {
      sink.push(`${ind}COMMENT ${JSON.stringify(node.text)}`);
      return;
    }
    if (node.type === 'decl') {
      const line = raw ? `DECL ${node.prop}: ${node.value}${node.important ? ' !important' : ''}`
        : declaration(node.prop, node.value, node.important);
      sink.push(ind + line);
      // A masked value is a range of the layout: from the colon and its white space to the end of
      // the value, as postcss reads it.
      if (!raw && ranges && /^DECL [^:]*<[a-z]+>/.test(line) && node.source && node.source.start) {
        const value = (node.raws.value && node.raws.value.raw) || node.value;
        const start = base + node.source.start.offset + node.prop.length +
          (node.raws.between || ':').length;
        ranges.push([start, start + value.trimEnd().length]);
      }
      return;
    }
    let kept = raw;
    if (node.type === 'atrule') {
      sink.push(`${ind}ATRULE @${node.name} ${JSON.stringify(node.params)}`);
      // @font-face, and any rule that loads a file, never counts.
      kept = raw || /^(?:-[a-z]+-)?(?:font-face|font-feature-values|import|charset|namespace|property)$/i
        .test(node.name);
    } else if (node.type === 'rule') {
      sink.push(`${ind}RULE ${JSON.stringify(node.selector)}`);
    } else {
      sink.push(`${ind}${String(node.type).toUpperCase()}`);
    }
    for (const child of node.nodes || []) cssWalk(child, depth + 1, kept, sink, ranges, base);
  }

  // cssLines returns the dump lines of the CSS text at depth, parsed with syntax, or throws the
  // syntax error. With ranges, it adds to it the range of each masked value, from base.
  function cssLines(syntax, css, depth, ranges = null, base = 0) {
    const sink = [];
    cssWalk(syntax.parse(css), depth, false, sink, ranges, base);
    return sink;
  }
  return { GROUPS, valueOk, declaration, classesLine, cssLines };
}

module.exports = { SUPPRESSION, lookOf };
