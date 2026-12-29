// Cuts each picture that is higher than MOST_HEIGHT into parts from top to bottom, at full
// width, for an agent that opens it: the agent gets a higher picture made smaller, so that a
// page of 11,000 px arrives too narrow to read. The stored picture stays as it is.
//
// It cuts the PNG that a browser writes, 8 bits per channel, RGB or RGBA, not interlaced, with
// no package and no browser, which a review session does not have.
// shortcut: a picture in another form, or one that cannot be read, stays whole; read that form
// here when a step stores one.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const { SCREENSHOT_MOST_BYTES } = require('./capture.cjs');
const { regular } = require('./runner.cjs');

const SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const MOST_HEIGHT = 2000;
// The rows that two parts share, so that a line of text at a cut is whole in one of them.
const OVERLAP = 100;
// The most bytes of the rows of one picture.
const MOST_RAW = 256 * 1024 * 1024;
const FOLDER = '.notes';

// chunksOf returns { header, body } of the PNG data: its IHDR and its IDAT chunks as one.
function chunksOf(data) {
  const body = [];
  let header = null;
  for (let at = SIGNATURE.length; at + 12 <= data.length;) {
    const end = at + 8 + data.readUInt32BE(at);
    const type = data.toString('latin1', at + 4, at + 8);
    if (type === 'IHDR') header = data.subarray(at + 8, end);
    if (type === 'IDAT') body.push(data.subarray(at + 8, end));
    at = end + 4;
  }
  return { header, body: Buffer.concat(body) };
}

// unfilter takes the filter of each row out of raw, in place: each row is a filter byte and
// stride bytes, and step is the bytes of one pixel.
function unfilter(raw, stride, step) {
  for (let row = 0; row < raw.length; row += stride + 1) {
    const filter = raw[row];
    raw[row] = 0;
    for (let at = row + 1; filter && at <= row + stride; at += 1) {
      const left = at - step > row ? raw[at - step] : 0;
      const up = row ? raw[at - stride - 1] : 0;
      const corner = row && at - step > row ? raw[at - stride - 1 - step] : 0;
      let add = left;
      if (filter === 2) add = up;
      if (filter === 3) add = (left + up) >> 1;
      if (filter === 4) {
        const a = Math.abs(up - corner);
        const b = Math.abs(left - corner);
        const c = Math.abs(left + up - 2 * corner);
        add = a <= b && a <= c ? left : (b <= c ? up : corner);
      }
      raw[at] = (raw[at] + add) & 255;
    }
  }
}

function chunk(type, data) {
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(zlib.crc32(out.subarray(4, data.length + 8)), data.length + 8);
  return out;
}

// cut returns the parts of the PNG data, each a PNG, or null for a picture of at most
// MOST_HEIGHT px and for one in a form that the top of this file leaves whole.
function cut(data) {
  if (!data.subarray(0, SIGNATURE.length).equals(SIGNATURE)) return null;
  const { header, body } = chunksOf(data);
  if (!header || header.length !== 13) return null;
  const [width, height] = [header.readUInt32BE(0), header.readUInt32BE(4)];
  const step = { 2: 3, 6: 4 }[header[9]];
  const stride = width * step;
  const size = height * (stride + 1);
  if (height <= MOST_HEIGHT || header[8] !== 8 || !step || header[12] || size > MOST_RAW) {
    return null;
  }
  const raw = zlib.inflateSync(body, { maxOutputLength: size });
  if (raw.length !== size) return null;
  unfilter(raw, stride, step);
  const parts = [];
  for (let top = 0; ; top += MOST_HEIGHT - OVERLAP) {
    const rows = Math.min(MOST_HEIGHT, height - top);
    const own = Buffer.from(header);
    own.writeUInt32BE(rows, 4);
    parts.push(Buffer.concat([SIGNATURE, chunk('IHDR', own), chunk('IDAT', zlib.deflateSync(
      raw.subarray(top * (stride + 1), (top + rows) * (stride + 1)))),
    chunk('IEND', Buffer.alloc(0))]));
    if (top + rows === height) return parts;
  }
}

// placeOf returns the folder below root for the parts of the pictures of source, a folder
// <name>/v<number> of an artifact.
const placeOf = (root, source) => path.join(root, FOLDER, `pictures-${path.resolve(source)
  .split(path.sep).slice(-2).join('-')}`);

// partsOf returns the paths of the parts of the picture file, <name>-part-<n>.png from top to
// bottom in folder, the one of placeOf below root by default, or [file] for a picture that stays
// whole, also when a part cannot be written.
function partsOf(root, file, folder = placeOf(root, path.dirname(file))) {
  try {
    const data = regular(file, SCREENSHOT_MOST_BYTES);
    const parts = data && cut(data);
    if (!parts) return [file];
    fs.mkdirSync(folder, { recursive: true });
    return parts.map((bytes, at) => {
      const part = path.join(folder, `${path.basename(file, '.png')}-part-${at + 1}.png`);
      fs.writeFileSync(part, bytes);
      return part;
    });
  } catch {
    return [file];
  }
}

// gathered returns the new folder FOLDER/pictures-pages below root with the pictures of each
// folder of sources for an agent, as { folder, names }: the parts of each that is cut, and a copy
// of each other one, with their file names. It returns null with no picture, or when one cannot be read or written.
function gathered(root, sources) {
  const folder = path.join(root, FOLDER, 'pictures-pages');
  try {
    fs.rmSync(folder, { recursive: true, force: true });
    const files = sources.flatMap((source) => fs.readdirSync(source)
      .filter((name) => name.endsWith('.png')).map((name) => path.join(source, name)));
    if (!files.length) return null;
    fs.mkdirSync(folder, { recursive: true });
    const names = files.flatMap((file) => partsOf(root, file, folder).map((part) => {
      if (part === file) fs.copyFileSync(file, path.join(folder, path.basename(file)));
      return path.basename(part);
    }));
    return { folder, names };
  } catch {
    return null;
  }
}

module.exports = { gathered, partsOf };
