// Fastest Phone Normalizer: single-pass byte scanner, E.164 or INVALID per line.
// Kept in .mjs (imported by main.ts) so Node skips type-stripping this file,
// per the rules' timing note; main.ts itself stays a one-line import.
import fs from 'node:fs';
const inputName = fs.readdirSync('/input')[0];
const raw = fs.readFileSync('/input/' + inputName);

// Indexed by the first three digits. Bits 0-1 hold the code width,
// bit 2 allows a trunk zero, and bit n accepts national length n.
const table = new Uint16Array(1000);
function addPlan(codes, lengths, trunk = true) {
  let mask = trunk ? 4 : 0;
  for (const n of lengths) mask |= 1 << n;
  for (const code of codes) {
    const width = code < 10 ? 1 : code < 100 ? 2 : 3;
    const span = width === 1 ? 100 : width === 2 ? 10 : 1;
    table.fill(mask | width, code * span, (code + 1) * span);
  }
}

addPlan([1, 30, 52], [10], false);
addPlan([34, 48, 56, 351, 420], [9], false);
addPlan([45, 47, 65, 852], [8], false);
addPlan([39], [6, 7, 8, 9, 10, 11], false);
addPlan([20, 60, 64, 82], [8, 9, 10]);
addPlan([27, 31, 33, 40, 41, 61, 94, 212, 254, 380, 966], [9]);
addPlan([32, 51, 66, 886, 971, 972], [8, 9]);
addPlan([44, 81, 84, 92], [9, 10]);
addPlan([46, 353], [7, 8, 9]);
addPlan([49], [6, 7, 8, 9, 10, 11]);
addPlan([55, 86], [10, 11]);
addPlan([90, 91], [10]);
addPlan([234], [8, 10]);

// Noise advances the input only. Digits also advance the scratch buffer.
const cls = new Uint8Array(128).fill(2);
cls.fill(1, 48, 58);
for (const c of ' \t-./()') cls[c.charCodeAt(0)] = 0;
for (const c of 'xXeE#') cls[c.charCodeAt(0)] = 3;

function scanExtension(i) {
  const c = raw[i++] | 32;
  if (c === 101) { // ext, ext. or extension
    if ((raw[i++] | 32) !== 120 || (raw[i++] | 32) !== 116) return -1;
    if (raw[i] === 46) i++;
    else if ((raw[i] | 32) === 101) {
      for (let j = 0; j < 6; j++) {
        if ((raw[i++] | 32) !== 'ension'.charCodeAt(j)) return -1;
      }
    }
  }

  while (raw[i] === 32 || raw[i] === 9) i++;
  const start = i;
  while (cls[raw[i]] === 1) i++;
  if (i === start || i - start > 6) return -1;
  while (raw[i] === 32 || raw[i] === 9) i++;
  return i;
}

// Reserve one byte before the digits for an inferred NANP code.
const buf = new Uint8Array(65);
buf[0] = 49;
function resolve(end, plus) {
  // Shortest is 39 + 6 digits. Longest includes 011, 49, 0 and 11 digits.
  if (end < 9 || end > 18) return -1;
  let start = 1;
  if (!plus) {
    if (buf[1] === 48) {
      if (buf[2] === 48) start = 3;
      else if (buf[2] === 49 && buf[3] === 49) start = 4;
      else return -1;
    } else if (end === 11 && buf[1] >= 50) return 0;
  }

  const prefix = buf[start] * 100 + buf[start + 1] * 10 + buf[start + 2] - 48 * 111;
  const plan = table[prefix];
  if (!plan) return -1;
  const width = plan & 3;
  let national = start + width;
  if (buf[national] === 48 && (plan & 4)) {
    // Slide only the calling code over the trunk zero.
    for (let j = national; j > start; j--) buf[j] = buf[j - 1];
    national++;
    start++;
  }
  const length = end - national;
  if (length < 6 || !(plan & (1 << length))) return -1;
  if (width === 1 && buf[national] < 50) return -1;
  if (buf[national] === 48 && (prefix < 390 || prefix > 399)) return -1;
  return start;
}

// Worst expansion is eight bytes per input byte for consecutive empty lines.
const out = Buffer.allocUnsafe(8 * (raw.length + 1));
const bad = Buffer.from('INVALID\n');
let pos = 0;
let i = 0;
while (i < raw.length) {
  let end = 1;
  let plus = false;
  for (;;) {
    let c = raw[i];
    let k = cls[c];
    while (k <= 1) {
      buf[end] = c;
      end += k;
      c = raw[++i];
      k = cls[c];
    }
    if (c === 43 && !plus && end === 1) {
      plus = true;
      i++;
    } else {
      if (k === 3) {
        const tail = scanExtension(i);
        if (tail !== -1) i = tail;
      }
      break;
    }
  }
  if (raw[i] === 13 && raw[i + 1] === 10) i++;
  if (raw[i] === 10 || i === raw.length) {
    i++;
    let start = resolve(end, plus);
    if (start !== -1) {
      out[pos++] = 43;
      while (start < end) out[pos++] = buf[start++];
      out[pos++] = 10;
      continue;
    }
  } else {
    while (i < raw.length && raw[i++] !== 10) {}
  }
  out.set(bad, pos);
  pos += 8;
}
fs.writeFileSync('/output/' + inputName.slice(0, -3) + '.out', out.subarray(0, pos));
