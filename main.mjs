// Fastest Phone Normalizer: single-pass byte scanner, E.164 or INVALID per line.
// Kept in .mjs (imported by main.ts) so Node skips type-stripping this file,
// per the rules' timing note; main.ts itself stays a one-line import.
import fs from 'node:fs';
const name = fs.readdirSync('/input')[0];
const input = fs.readFileSync('/input/' + name);

// Indexed by the first three digits. Bits 0-1 hold the code width,
// bit 2 allows a trunk zero, and bit n accepts national length n.
const plans = new Uint16Array(1000);
function register(codes, lengths, trunk = true) {
  let mask = trunk ? 4 : 0;
  for (const n of lengths) mask |= 1 << n;
  for (const code of codes) {
    const width = code < 10 ? 1 : code < 100 ? 2 : 3;
    const span = width === 1 ? 100 : width === 2 ? 10 : 1;
    plans.fill(mask | width, code * span, (code + 1) * span);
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

// Noise advances the input only. Digits also advance the scratch buffer.
const kind = new Uint8Array(128).fill(2);
kind.fill(1, 48, 58);
for (const c of ' \t-./()') kind[c.charCodeAt(0)] = 0;
for (const c of 'xXeE#') kind[c.charCodeAt(0)] = 3;

function extension(i) {
  const c = input[i++] | 32;
  if (c === 101) { // ext, ext. or extension
    if ((input[i++] | 32) !== 120 || (input[i++] | 32) !== 116) return -1;
    if (input[i] === 46) i++;
    else if ((input[i] | 32) === 101) {
      for (let j = 0; j < 6; j++) {
        if ((input[i++] | 32) !== 'ension'.charCodeAt(j)) return -1;
      }
    }
  }

  while (input[i] === 32 || input[i] === 9) i++;
  const start = i;
  while (kind[input[i]] === 1) i++;
  if (i === start || i - start > 6) return -1;
  while (input[i] === 32 || input[i] === 9) i++;
  return i;
}

// Reserve one byte before the digits for an inferred NANP code.
const digits = new Uint8Array(65);
digits[0] = 49;
function normalize(end, plus) {
  // Shortest is 39 + 6 digits. Longest includes 011, 49, 0 and 11 digits.
  if (end < 9 || end > 18) return -1;
  let start = 1;
  if (!plus) {
    if (digits[1] === 48) {
      if (digits[2] === 48) start = 3;
      else if (digits[2] === 49 && digits[3] === 49) start = 4;
      else return -1;
    } else if (end === 11 && digits[1] >= 50) return 0;
  }

  const prefix = digits[start] * 100 + digits[start + 1] * 10 + digits[start + 2] - 48 * 111;
  const plan = plans[prefix];
  if (!plan) return -1;
  const width = plan & 3;
  let national = start + width;
  if (digits[national] === 48 && (plan & 4)) {
    // Slide only the calling code over the trunk zero.
    for (let j = national; j > start; j--) digits[j] = digits[j - 1];
    national++;
    start++;
  }
  const length = end - national;
  if (length < 6 || !(plan & (1 << length))) return -1;
  if (width === 1 && digits[national] < 50) return -1;
  if (digits[national] === 48 && (prefix < 390 || prefix > 399)) return -1;
  return start;
}

// Worst expansion is eight bytes per input byte for consecutive empty lines.
const output = Buffer.allocUnsafe(8 * (input.length + 1));
const invalid = Buffer.from('INVALID\n');
let pos = 0;
let i = 0;
while (i < input.length) {
  let end = 1;
  let plus = false;
  for (;;) {
    let c = input[i];
    let k = kind[c];
    while (k <= 1) {
      digits[end] = c;
      end += k;
      c = input[++i];
      k = kind[c];
    }
    if (c === 43 && !plus && end === 1) {
      plus = true;
      i++;
    } else {
      if (k === 3) {
        const tail = extension(i);
        if (tail !== -1) i = tail;
      }
      break;
    }
  }
  if (input[i] === 13 && input[i + 1] === 10) i++;
  if (input[i] === 10 || i === input.length) {
    i++;
    let start = normalize(end, plus);
    if (start !== -1) {
      output[pos++] = 43;
      while (start < end) output[pos++] = digits[start++];
      output[pos++] = 10;
      continue;
    }
  } else {
    while (i < input.length && input[i++] !== 10) {}
  }
  output.set(invalid, pos);
  pos += 8;
}
fs.writeFileSync('/output/' + name.slice(0, -3) + '.out', output.subarray(0, pos));
