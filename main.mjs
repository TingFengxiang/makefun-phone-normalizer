// Keep the scanner in plain JavaScript so Node only processes the import as TypeScript.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const filename = readdirSync('/input')[0];
const source = readFileSync('/input/' + filename);

// Expand each calling code to all matching three-digit prefixes. A lookup
// returns the code size in bits 0–1, the trunk flag in bit 2 and a set of
// permitted national digit counts in bits 6 and above.
const routing = new Uint16Array(1000);
const DROP_ZERO = 4;
function register(callingCodes, sizes, stripZero = true) {
  let flags = stripZero ? DROP_ZERO : 0;
  for (const size of sizes) flags |= 1 << size;
  for (const cc of callingCodes) {
    const digits = cc < 10 ? 1 : cc < 100 ? 2 : 3;
    const block = digits === 1 ? 100 : digits === 2 ? 10 : 1;
    const first = cc * block;
    routing.fill(flags | digits, first, first + block);
  }
}

register([1, 30, 52], [10], false);
register([34, 48, 56, 351, 420], [9], false);
register([45, 47, 65, 852], [8], false);
register([39], [6, 7, 8, 9, 10, 11], false);
register([20, 60, 64, 82], [8, 9, 10]);
register([27, 31, 33, 40, 41, 61, 94, 212, 254, 380, 966], [9]);
register([32, 51, 66, 886, 971, 972], [8, 9]);
register([44, 81, 84, 92], [9, 10]);
register([46, 353], [7, 8, 9]);
register([49], [6, 7, 8, 9, 10, 11]);
register([55, 86], [10, 11]);
register([90, 91], [10]);
register([234], [8, 10]);

// The two common classes double as increments for the digit cursor.
// All other bytes, including those outside ASCII, stop the inner loop.
const byteKind = new Uint8Array(128).fill(2);
byteKind.fill(1, 48, 58);
for (const separator of ' \t-./()') byteKind[separator.charCodeAt(0)] = 0;
for (const marker of '#xXeE') byteKind[marker.charCodeAt(0)] = 3;

// Return the position after an extension, leaving the line ending to the caller.
function extensionEnd(at) {
  const marker = source[at++] | 32;
  if (marker === 101) {
    // Fold ASCII case while matching the rest of ext, ext. or extension.
    if ((source[at++] | 32) !== 120 || (source[at++] | 32) !== 116) return -1;
    if (source[at] === 46) {
      at++;
    } else if ((source[at] | 32) === 101) {
      for (let offset = 0; offset < 6; offset++) {
        if ((source[at++] | 32) !== 'ension'.charCodeAt(offset)) return -1;
      }
    }
  }

  while (source[at] === 32 || source[at] === 9) at++;
  const firstDigit = at;
  while (byteKind[source[at]] === 1) at++;
  if (at === firstDigit || at - firstDigit > 6) return -1;
  while (source[at] === 32 || source[at] === 9) at++;
  return at;
}

// Index zero supplies the implicit 1 for a ten-digit NANP number.
const number = new Uint8Array(65);
number[0] = 49;

function normalizedStart(limit, explicitPlus) {
  // The cursor starts at 1. The extremes are 39 + 6 digits and 011 + 49 + 0 + 11 digits.
  if (limit < 9 || limit > 18) return -1;
  let from = 1;
  if (!explicitPlus) {
    if (number[1] === 48) {
      if (number[2] === 48) from = 3;
      else if (number[2] === 49 && number[3] === 49) from = 4;
      else return -1;
    } else if (limit === 11 && number[1] >= 50) {
      return 0;
    }
  }

  const key = 100 * number[from] + 10 * number[from + 1] + number[from + 2] - 111 * 48;
  const rules = routing[key];
  if (!rules) return -1;

  const codeSize = rules & 3;
  let local = from + codeSize;
  if (number[local] === 48 && (rules & DROP_ZERO)) {
    // Moving the code right by one keeps the national digits in place.
    for (let slot = local; slot > from; slot--) number[slot] = number[slot - 1];
    from++;
    local++;
  }

  const count = limit - local;
  if (count < 6 || !(rules & (1 << count))) return -1;
  const leading = number[local];
  if (codeSize === 1 && leading < 50) return -1;
  // Italy keeps a leading zero as part of the national number.
  if (leading === 48 && (key < 390 || key > 399)) return -1;
  return from;
}

const rejected = Buffer.from('INVALID\n');
const rejectedBytes = rejected.length;
// A sequence of empty lines gives the maximum expansion.
const result = Buffer.allocUnsafe(rejectedBytes * (source.length + 1));
let written = 0;
let cursor = 0;
while (cursor < source.length) {
  let limit = 1;
  let explicitPlus = false;
  for (;;) {
    let byte = source[cursor];
    let kind = byteKind[byte];
    while (kind <= 1) {
      // A separator leaves its slot available for the next digit.
      number[limit] = byte;
      limit += kind;
      byte = source[++cursor];
      kind = byteKind[byte];
    }
    if (byte === 43 && limit === 1 && !explicitPlus) {
      explicitPlus = true;
      cursor++;
      continue;
    }
    if (kind === 3) {
      const after = extensionEnd(cursor);
      if (after !== -1) cursor = after;
    }
    break;
  }

  if (source[cursor] === 13 && source[cursor + 1] === 10) cursor++;
  if (source[cursor] === 10 || cursor === source.length) {
    cursor++;
    let read = normalizedStart(limit, explicitPlus);
    if (read !== -1) {
      result[written++] = 43;
      while (read < limit) result[written++] = number[read++];
      result[written++] = 10;
      continue;
    }
  } else {
    // Discard the remainder of a malformed line, including its newline.
    while (cursor < source.length && source[cursor++] !== 10) {}
  }
  result.set(rejected, written);
  written += rejectedBytes;
}

writeFileSync('/output/' + filename.slice(0, -3) + '.out', result.subarray(0, written));
