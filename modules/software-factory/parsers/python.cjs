// The parser plugin of Python: the dump of a .py file in comment and text mode. The program
// PY_DUMP, run by python3 3.9 or later, the first on the PATH of the proof, prints the AST of
// the file with ast.parse, which compiles and runs nothing, and the token stream without
// comments, so that 0x10 and 16, or 'a' and "a", differ. A comment that a tool reads (noqa,
// type:, pragma, pylint:, and the like), a shebang on line 1 and a coding line on line 1 or 2
// are directives: the proof compares their text too. In text mode the program masks a string
// only when it sits itself in a display position of the table python, which this plugin claims
// in kind_data of short-path.json (lib/display-positions.cjs of running-a-software-workflow),
// and the deny list of the data finds it plain. Python before 3.14 parses no t-string.
'use strict';

// The Python mirror of plainBy of lib/text-deny.cjs: the patterns are argv[2], as JSON, and the
// class of the ignorable code points argv[3]. re.ASCII makes \w, \d, \s, \b and the case
// folding mean ASCII, as they do in the JavaScript of the patterns.
const PY_DENY = String.raw`
DENY = re.compile("|".join("(?:%s)" % one for one in json.loads(
    sys.argv[2] if len(sys.argv) > 2 else "[]")), re.I | re.ASCII)
IGNORABLE = re.compile(sys.argv[3] if len(sys.argv) > 3 else "(?!)")

def denied(value):
    """A string is no text for a person by DENY, in any of its forms (lib/text-deny.cjs)."""
    forms = [value, unicodedata.normalize("NFKC", value)]
    forms += [IGNORABLE.sub("", one).replace("。", ".").replace("｡", ".") for one in forms]
    forms += [re.sub(r"[\t\n\r]", "", one) for one in forms]
    return any(DENY.search(one) for one in forms)
`;

// The program that prints the dump of a Python file: stdin is the file, stdout the dump, and
// stderr "parse error: <reason>" with exit status 3 when the file does not parse.
const PY_DUMP = String.raw`
import ast, io, json, re, sys, tokenize, unicodedata
PY_DIRECTIVE = re.compile(
    r"noqa|nosec|pragma\s{0,20}:?\s{0,20}no\s{0,20}(cover|branch)|(^|#)\s{0,20}type\s{0,20}:"
    r"|\b(pyright|mypy|pylint|isort|fmt|ruff|yapf|pyre|pytype)\s{0,20}:"
    r"|nosemgrep|nosonar|lgtm|codeql|gitleaks|allowlist\s{1,20}secret|pyre-(ignore|fixme)|snyk"
    r"|trufflehog|detect-secrets|bandit"
    r"|\b(ignor|skip|disabl|suppress|allowlist|nolint|noinspection|nosec|nocheck)\w*"
    r"|formatter:\s{0,20}(off|on)",
    re.I,
)
PY_CODING = re.compile(rb"^[ \t\f]*#.*?coding[:=]", re.I)
MODE = sys.argv[1] if len(sys.argv) > 1 else "comment"

def layout(text, comments, masks):
    """The text with the comments left out and each mask replaced by one mark (lib/layout.cjs)."""
    ranges = sorted([(s, min(e, len(text)), True) for s, e in masks] +
                    [(s, min(e, len(text)), False) for s, e in comments],
                    key=lambda r: (r[0], -r[1]))
    ranges = [r for r in ranges if 0 <= r[0] < r[1]]
    out, at = [], 0
    for s, e, mask in ranges:
        if s < at:
            continue
        if mask:
            out.append(text[at:s])
            out.append("\u0001")
            at = e
            continue
        frm = s
        while frm > at and text[frm - 1] in " \t":
            frm -= 1
        line_start = frm == 0 or text[frm - 1] in "\r\n"
        after = e
        while after < len(text) and text[after] in " \t":
            after += 1
        line_end = after >= len(text) or text[after] in "\r\n"
        if line_start and line_end:
            to = after
            if text[to:to + 2] == "\r\n":
                to += 2
            elif to < len(text):
                to += 1
            out.append(text[at:frm])
            at = to
        elif line_start:
            out.append(text[at:s])
            at = after
        else:
            out.append(text[at:frm])
            at = e
    out.append(text[at:])
    return re.sub(r"[ \t]+(?=\r?\n|\r|$)", "", "".join(out))
def fail(reason):
    sys.stderr.write("parse error: " + reason.replace("\n", " ") + "\n")
    sys.exit(3)
data = sys.stdin.buffer.read()

${PY_DENY}
# The display positions of the table python of the data, as JSON: argv[4].
POSITIONS = json.loads(sys.argv[4]) if len(sys.argv) > 4 else {}
OUTPUT_CALLS = POSITIONS.get("output_calls", {})
ERROR_CALLS = POSITIONS.get("error_calls", {})
I18N_CALLS = POSITIONS.get("i18n_calls", {})

def name_matches(pattern, name):
    """The forms of a name in lib/display-positions.cjs: a name, "a.*" and "*Error"."""
    if pattern.startswith("*"):
        last = name.split(".")[-1]
        return re.match("[A-Z]", last) is not None and last.endswith(pattern[1:])
    if pattern.endswith(".*"):
        rest = name[len(pattern) - 1:]
        return name.startswith(pattern[:-1]) and rest != "" and "." not in rest
    return name == pattern

def argument_of(table, name):
    """The index of the text argument of the callee name, by the first pattern that matches."""
    for pattern, index in table.items():
        if name_matches(pattern, name):
            return index
    return None

def dotted(node):
    """The name of a callee written as names joined by dots, or None."""
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        base = dotted(node.value)
        return None if base is None else base + "." + node.attr
    return None

class Display(ast.NodeVisitor):
    """Collects the strings that are text for a person: a string that is itself the text argument
    of an output call, of a translation call, or of an error constructor in a raise statement,
    by the positions above. A string bound to a name first, a concatenation, an f-string, a
    docstring, a key and the rest are code. The deny list applies too: a string with a link,
    markup, a template, SQL, shell syntax or a path is code (DENY)."""
    def __init__(self):
        self.shown = set()
    def take(self, call, table):
        name = dotted(call.func)
        index = None if name is None else argument_of(table, name)
        if index is None or index >= len(call.args):
            return
        if any(isinstance(one, ast.Starred) for one in call.args[:index + 1]):
            return
        arg = call.args[index]
        if isinstance(arg, ast.Constant) and isinstance(arg.value, str) and not denied(arg.value):
            self.shown.add(id(arg))
    def visit_Call(self, node):
        self.take(node, OUTPUT_CALLS)
        self.take(node, I18N_CALLS)
        self.generic_visit(node)
    def visit_Raise(self, node):
        if isinstance(node.exc, ast.Call):
            self.take(node.exc, ERROR_CALLS)
        self.generic_visit(node)

class Mask(ast.NodeTransformer):
    def __init__(self, shown):
        self.shown = shown
    def visit_Constant(self, node):
        if isinstance(node.value, str) and id(node) in self.shown:
            return ast.copy_location(ast.Constant(value="STR"), node)
        return node

try:
    tree = ast.parse(data)
    if MODE == "text":
        display = Display()
        display.visit(tree)
        tree = Mask(display.shown).visit(tree)
    out = [ast.dump(tree, include_attributes=False, indent=1)]
    for n, line in enumerate(data.splitlines()[:2], 1):
        if (n == 1 and line.startswith(b"#!")) or PY_CODING.match(line):
            out.append("DIRECTIVE line %d: %r" % (n, line))
    skip_text = {tokenize.INDENT, tokenize.DEDENT, tokenize.NEWLINE}
    for t in tokenize.tokenize(io.BytesIO(data).readline):
        if t.type == tokenize.COMMENT:
            if MODE == "text":
                out.append("COMMENT " + t.string)
            elif PY_DIRECTIVE.search(t.string):
                out.append("DIRECTIVE " + t.string)
        elif t.type == tokenize.NL:
            continue
        elif t.type in skip_text:
            out.append(tokenize.tok_name[t.type])
        elif MODE == "text" and t.type in (tokenize.STRING, getattr(tokenize, "FSTRING_MIDDLE", -1)):
            out.append("%s STR" % tokenize.tok_name[t.type])
        else:
            out.append("%s %r" % (tokenize.tok_name[t.type], t.string))
    # The layout: the text without the comments, and with each masked string a mark.
    src = data.decode(tokenize.detect_encoding(io.BytesIO(data).readline)[0])
    starts, total = [], 0
    for one in src.split("\n"):
        starts.append(total)
        total += len(one) + 1
    comment_ranges, mask_ranges = [], []
    fstring_middle = getattr(tokenize, "FSTRING_MIDDLE", -1)
    for t in tokenize.generate_tokens(io.StringIO(src).readline):
        if t.type == tokenize.COMMENT and MODE != "text" and not PY_DIRECTIVE.search(t.string):
            comment_ranges.append((starts[t.start[0] - 1] + t.start[1],
                                   starts[t.end[0] - 1] + t.end[1]))
        elif MODE == "text" and t.type in (tokenize.STRING, fstring_middle):
            mask_ranges.append((starts[t.start[0] - 1] + t.start[1],
                                starts[t.end[0] - 1] + t.end[1]))
    out.append("LAYOUT " + json.dumps(layout(src, comment_ranges, mask_ranges)))
except RecursionError:
    fail("the file nests too deeply")
except MemoryError:
    fail("the parse ran out of memory")
except Exception as e:
    fail(str(e) or type(e).__name__)
sys.stdout.buffer.write("\n".join(out).encode("utf-8", "replace"))
`;

// dump returns { dump } for the bytes of a Python file in mode, or { problem, note }, with data
// the entry of the kind of mode in kind_data. version is the version of the python3 that run
// runs.
function dump({ bytes, mode, data, run, version, helpers }) {
  const text = mode === 'text';
  const ran = run(() => ['-I', '-S', '-c', PY_DUMP, mode,
    JSON.stringify(text ? data.deny.map(helpers.ascii) : []), helpers.IGNORABLE_PYTHON,
    JSON.stringify(text ? data.python : {})], { input: bytes });
  if (ran.problem) return { problem: ran.problem };
  if (ran.status !== 0) {
    const [major, minor] = version.split('.').map(Number);
    return { problem: helpers.firstLine(ran.err, []) || `python exit ${ran.status}`,
      note: major === 3 && minor < 14 ? ` Python ${version} parses no t-string, so a file ` +
        'with one fails.' : '' };
  }
  return { dump: ran.out };
}

module.exports = {
  id: 'python',
  extensions: { '.py': 'py' },
  modes: ['comment', 'text'],
  needs: { program: { command: 'python3', version: '3.9',
    versionArgs: ['-I', '-S', '-c', 'import sys; print("%d.%d" % sys.version_info[:2])'] } },
  kindData: { 'a text value in a code file': ['python'] },
  validate: (kind, key, value, helpers) => helpers.callTableForm(value),
  dump,
  PY_DENY,
};
