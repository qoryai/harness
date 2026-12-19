// The display positions of the kind "a text value in a code file": the places where a string of
// a code file is text for a person. The data is the entry of the kind in kind_data of
// short-path.json, so that a place is added there and in no code:
// - attributes: the names of the attributes, in HTML and JSX, whose value is text;
// - props: the names of the props of a JSX component whose value is text;
// - a call table of a parser plugin, such as javascript and python: the calls whose argument is
//   text, in the files of that plugin. Each of output_calls, error_calls and i18n_calls is an
//   object from the name of a callee to the index of the argument that is the text, counted
//   from 0, or null for a callee that has no such argument (gettext("Save") has the text as its
//   key, so no argument of it is text). A name is written in one of three forms: `print`,
//   `i18n.t` (the name, with its dots), `console.*` (any one name after `console.`) or `*Error`
//   (a class name: its last part starts with a capital letter and ends with `Error`, such as
//   `Error`, `TypeError` and `errors.HttpError`, and never `setError` or `handleError`). The
//   first entry that matches a name sets the index.
// Besides these tables, the dump of JSX and HTML never reads the text of <script>, <style> and
// <noscript> as text, and never an attribute of <link> and <style>. In TypeScript and JavaScript,
// an error counts only as `new X(...)` or `throw X(...)` with a bare name X, as `raise` does in
// Python.
// A string passes the proof as text only when it is itself one of these places, never by the
// name that it was bound to or the expression that contains it (the parser plugins in the
// folder parsers of software-factory), and when the deny list of the data finds it plain
// (lib/text-deny.cjs).
'use strict';

const KIND = 'a text value in a code file';
// The members of a call table.
const CALL_TABLES = ['output_calls', 'error_calls', 'i18n_calls'];
// A name of a callee: names joined by dots, "a.*" for any one name after "a.", or "*Part" for a
// name whose last part ends with Part.
const CALLEE = /^(?:\*[A-Za-z_$][\w$]*|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*(?:\.\*)?)$/;

// matches reports whether the name of a callee, such as "console.log", has the form of pattern.
function matches(pattern, name) {
  if (pattern.startsWith('*')) {
    const last = name.split('.').pop();
    return /^[A-Z]/.test(last) && last.endsWith(pattern.slice(1));
  }
  if (pattern.endsWith('.*')) {
    const rest = name.slice(pattern.length - 1);
    return name.startsWith(pattern.slice(0, -1)) && rest !== '' && !rest.includes('.');
  }
  return name === pattern;
}

// argumentOf returns the index of the argument that is text for the callee name, from the first
// pattern of table that matches it, or null when no pattern matches or the match has no index.
function argumentOf(table, name) {
  for (const [pattern, index] of Object.entries(table)) {
    if (matches(pattern, name)) return index;
  }
  return null;
}

// callTableForm returns why value is no call table, with the isObject, jsonKind and quote of
// lib, or null.
function callTableForm(value, { isObject, jsonKind, quote }) {
  if (!isObject(value)) return `is ${jsonKind(value)}, not an object`;
  const other = Object.keys(value).find((key) => !CALL_TABLES.includes(key));
  if (other !== undefined) return `has the key ${quote(other)}`;
  for (const table of CALL_TABLES) {
    if (!isObject(value[table])) return `has no ${table}, an object`;
    for (const [name, index] of Object.entries(value[table])) {
      if (!CALLEE.test(name)) return `${table} has the name ${quote(name)}, no callee`;
      if (index !== null && !(Number.isInteger(index) && index >= 0 && index <= 9)) {
        return `${table} has for ${quote(name)} no index from 0 to 9, or null`;
      }
    }
  }
  return null;
}

module.exports = { KIND, matches, argumentOf, callTableForm };
