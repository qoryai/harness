// Tests of modules/software-factory/plugins/images/resize-image.sh, the script of the change
// command image: the paths it refuses (outside the checkout, through .., absolute, through a
// link, through a folder whose name ends in a newline, in .git, an output in .qory/ or one that
// git ignores), the formats it refuses (svg and others), the sizes it refuses, and, where
// ffmpeg is on the PATH, a resize to PNG, JPEG, GIF and WebP. Each case runs with sh, and with
// dash where it is installed, as the image of a run may have either as /bin/sh.
'use strict';

const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const zlib = require('node:zlib');

const SCRIPT = path.join(__dirname, '..',
  'modules/software-factory/plugins/images/resize-image.sh');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'resize-image-test-')));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// found returns the path of program on the PATH, or null.
const found = (program) => {
  const got = spawnSync('sh', ['-c', `command -v ${program}`], { encoding: 'utf8' });
  return got.status === 0 ? got.stdout.trim() : null;
};
const FFMPEG = found('ffmpeg');
// The encoders of the ffmpeg on the PATH, or none.
const ENCODERS = FFMPEG ? execFileSync('ffmpeg', ['-hide_banner', '-encoders'],
  { encoding: 'utf8' }) : '';
const WEBP = / libwebp/.test(ENCODERS);
const SHELLS = [found('sh'), found('dash')].filter(Boolean);

// chunk returns the PNG chunk of type with data.
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([Buffer.from(type), data])));
  return Buffer.concat([length, Buffer.from(type), data, crc]);
}

// A red PNG of 4 x 2 pixels, 8-bit RGB: each row has the filter byte 0, then its pixels.
const header = Buffer.alloc(13);
header.writeUInt32BE(4, 0);
header.writeUInt32BE(2, 4);
header.set([8, 2, 0, 0, 0], 8);
const row = Buffer.from([0, ...Array(4).fill([255, 0, 0]).flat()]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(Buffer.concat([row, row]))),
  chunk('IEND', Buffer.alloc(0))]);

let count = 0;
// checkout returns the top of a new git checkout with logo.png and a folder assets/, which
// ignores the folder build/.
function checkout() {
  const top = path.join(tmp, `checkout-${++count}`);
  fs.mkdirSync(path.join(top, 'assets'), { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: top });
  fs.writeFileSync(path.join(top, 'logo.png'), PNG);
  fs.writeFileSync(path.join(top, '.gitignore'), 'build/\n');
  fs.mkdirSync(path.join(top, 'build'));
  return top;
}

// resize runs the script with args in top, with shell, and returns its exit and the first
// line of its errors.
function resize(top, args, { shell = SHELLS[0], env = process.env } = {}) {
  const got = spawnSync(shell, [SCRIPT, ...args], { cwd: top, env, encoding: 'utf8' });
  return { status: got.status, line: got.stderr.split('\n')[0], err: got.stderr };
}

// size returns [width, height] of a PNG, GIF or WebP (VP8, VP8L or VP8X) file.
function size(file) {
  const data = fs.readFileSync(file);
  if (data.subarray(1, 4).toString() === 'PNG') {
    return [data.readUInt32BE(16), data.readUInt32BE(20)];
  }
  if (data.subarray(0, 3).toString() === 'GIF') return [data.readUInt16LE(6), data.readUInt16LE(8)];
  assert.equal(data.subarray(8, 12).toString(), 'WEBP', file);
  const chunk = data.subarray(12, 16).toString();
  if (chunk === 'VP8 ') return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
  if (chunk === 'VP8X') return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1];
  assert.equal(chunk, 'VP8L', file);
  const bits = data.readUInt32LE(21);
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
}

// leftovers returns the work folders of the script left in folder.
const leftovers = (folder) => fs.readdirSync(folder).filter((name) =>
  name.startsWith('.resize-image.'));

for (const shell of SHELLS) {
  const name = path.basename(shell);
  test(`${name}: a path outside the checkout, through a link or in .git is refused`, () => {
    const top = checkout();
    const outside = path.join(tmp, `outside-${++count}`);
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'secret.png'), PNG);
    fs.symlinkSync(outside, path.join(top, 'out'));
    fs.symlinkSync(path.join(outside, 'secret.png'), path.join(top, 'linked.png'));
    // A link nl to the folder "d\n", which has a plain a.png, and d/a.png, a link out of the
    // checkout: a real path cut at its trailing newline would name d/a.png.
    fs.mkdirSync(path.join(top, 'd\n'));
    fs.writeFileSync(path.join(top, 'd\n', 'a.png'), PNG);
    fs.mkdirSync(path.join(top, 'd'));
    fs.symlinkSync(path.join(outside, 'secret.png'), path.join(top, 'd', 'a.png'));
    fs.symlinkSync('d\n', path.join(top, 'nl'));
    fs.mkdirSync(path.join(top, '.qory'));
    const newline = 'Give a path with no newline.';
    const inside = 'Give a path inside the checkout.';
    for (const [args, line] of [
      [['logo.png', '../x.png', '2', '1'], inside],
      [['logo.png', 'assets/../../x.png', '2', '1'], inside],
      [['../logo.png', 'x.png', '2', '1'], inside],
      [[path.join(outside, 'secret.png'), 'x.png', '2', '1'], inside],
      [['logo.png', path.join(outside, 'x.png'), '2', '1'], inside],
      [['logo.png', '/x.png', '2', '1'], inside],
      [['out/secret.png', 'x.png', '2', '1'], inside],
      [['logo.png', 'out/x.png', '2', '1'], inside],
      [['linked.png', 'x.png', '2', '1'], 'Give a path that is no link.'],
      [['logo.png', 'linked.png', '2', '1'], 'Give a path that is no link.'],
      [['logo.png', '.git/x.png', '2', '1'], 'Give a path outside .git.'],
      [['logo.png', 'assets/../.git/x.png', '2', '1'], 'Give a path outside .git.'],
      [['logo.png', 'none/x.png', '2', '1'], 'Give a path in a folder that exists.'],
      [['missing.png', 'x.png', '2', '1'], 'Give an input file that exists.'],
      [['nl/a.png', 'x.png', '2', '1'], newline],
      [['logo.png', 'nl/x.png', '2', '1'], newline],
      [['d\n/a.png', 'x.png', '2', '1'], newline],
      [['logo.png', 'x\n.png', '2', '1'], newline],
      [['d/a.png', 'x.png', '2', '1'], 'Give a path that is no link.'],
      [['logo.png', '.qory/x.png', '2', '1'], 'Give an output path outside .qory.'],
      [['logo.png', 'build/x.png', '2', '1'], 'Give an output path that git does not ignore.'],
    ]) {
      const got = resize(top, args, { shell });
      assert.deepEqual([got.status, got.line], [2, line], args.join(' '));
    }
    assert.deepEqual(fs.readdirSync(outside), ['secret.png']);
    assert.equal(fs.existsSync(path.join(tmp, 'x.png')), false);
    assert.equal(fs.existsSync(path.join(top, '.git', 'x.png')), false);
    assert.deepEqual([...fs.readdirSync(path.join(top, '.qory')),
      ...fs.readdirSync(path.join(top, 'build'))], []);
  });

  test(`${name}: only raster files, four arguments and whole sizes from 1 to 16383 pass`, () => {
    const top = checkout();
    fs.writeFileSync(path.join(top, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    fs.mkdirSync(path.join(top, 'folder.png'));
    const raster = 'Give a .png, .jpg, .jpeg, .webp or .gif file.';
    for (const [args, line] of [
      [['logo.svg', 'x.png', '2', '1'], raster],
      [['logo.png', 'x.svg', '2', '1'], raster],
      [['logo.png', 'x.png.svg', '2', '1'], raster],
      [['logo.png', 'x.mp4', '2', '1'], raster],
      [['logo.png', 'x', '2', '1'], raster],
      [['-i', 'x.png', '2', '1'], raster],
      [['logo.png', 'folder.png', '2', '1'], 'Give an output path that is no folder.'],
      [['logo.png', 'x.png', '2'], 'Give image 4 arguments: <input> <output> <width> <height>.'],
      [['logo.png', 'x.png', '2', '1', '-y'],
        'Give image 4 arguments: <input> <output> <width> <height>.'],
      ...['0', '01', '-1', '1.5', 'a', '', '16384', '99999', '123456', '2 '].map((bad) =>
        [['logo.png', 'x.png', bad, '1'], 'Give the width as a whole number from 1 to 16383.']),
      [['logo.png', 'x.png', '2', '0'], 'Give the height as a whole number from 1 to 16383.'],
    ]) {
      const got = resize(top, args, { shell });
      assert.deepEqual([got.status, got.line], [2, line], args.join(' '));
    }
    assert.equal(fs.existsSync(path.join(top, 'x.png')), false);
  });

  test(`${name}: with no ffmpeg on the PATH, the script stops with a report`, () => {
    const top = checkout();
    // A PATH with git and the programs of the shell, and no ffmpeg.
    const bin = path.join(tmp, `bin-${++count}`);
    fs.mkdirSync(bin);
    fs.symlinkSync(found('git'), path.join(bin, 'git'));
    const got = resize(top, ['logo.png', 'x.png', '2', '1'], { shell, env: { PATH: bin } });
    assert.deepEqual([got.status, got.line],
      [1, 'Report "Blocked: no tool can resize images": ffmpeg is missing.']);
  });

  test(`${name}: ffmpeg writes the output at its size, also over the input`,
    { skip: !FFMPEG && 'ffmpeg is not on the PATH' }, () => {
    const top = checkout();
    for (const [output, width, height] of [['assets/logo-small.png', 3, 1],
      ['assets/../logo-wide.png', 200, 50], [path.join(top, 'assets/logo.gif'), 5, 7],
      ['assets/logo@2x.jpg', 8, 4]]) {
      const got = resize(top, ['logo.png', output, String(width), String(height)], { shell });
      assert.equal(got.status, 0, got.err);
      if (!output.endsWith('.jpg')) {
        assert.deepEqual(size(path.resolve(top, output)), [width, height]);
      }
    }
    assert.equal(fs.readFileSync(path.join(top, 'assets/logo@2x.jpg')).readUInt16BE(0), 0xffd8);
    // The input may be the output: the file of ffmpeg replaces it.
    const same = resize(top, ['assets/logo-small.png', 'assets/logo-small.png', '2', '2'],
      { shell });
    assert.equal(same.status, 0, same.err);
    assert.deepEqual(size(path.join(top, 'assets/logo-small.png')), [2, 2]);
    assert.deepEqual([...leftovers(top), ...leftovers(path.join(top, 'assets'))], []);
  });

  test(`${name}: a file that is no image of its extension fails and changes nothing`,
    { skip: !FFMPEG && 'ffmpeg is not on the PATH' }, () => {
    const top = checkout();
    // A playlist named .png, which ffmpeg would read as a playlist if it guessed the format.
    fs.writeFileSync(path.join(top, 'list.png'), '#EXTM3U\n#EXTINF:1,\nlogo.png\n');
    fs.writeFileSync(path.join(top, 'old.png'), 'old');
    const got = resize(top, ['list.png', 'old.png', '2', '1'], { shell });
    assert.equal(got.status, 1, got.err);
    assert.equal(fs.readFileSync(path.join(top, 'old.png'), 'utf8'), 'old');
    assert.deepEqual(leftovers(top), []);
  });

  test(`${name}: ffmpeg writes a WebP at its size, or the script stops with a report`,
    { skip: !FFMPEG && 'ffmpeg is not on the PATH' }, (t) => {
    const top = checkout();
    const got = resize(top, ['logo.png', 'assets/logo.webp', '200', '50'], { shell });
    t.diagnostic(WEBP ? 'The ffmpeg on the PATH writes WebP.'
      : 'The ffmpeg on the PATH has no libwebp encoder, so the WebP resize is not proven here.');
    if (!WEBP) {
      assert.deepEqual([got.status, got.line],
        [1, 'Report "Blocked: no tool can write WebP": ffmpeg has no WebP encoder.']);
      assert.equal(fs.existsSync(path.join(top, 'assets/logo.webp')), false);
      return;
    }
    assert.equal(got.status, 0, got.err);
    assert.deepEqual(size(path.join(top, 'assets/logo.webp')), [200, 50]);
  });
}
