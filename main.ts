// Fastest Top-10 Word Frequency Sprint in Node
// Reads the single input file, counts lowercase words, writes the ten most
// frequent (count desc, word asc) to the matching output file.
//
// Short words (<= 10 letters) are packed into a 50-bit number, five bits per
// letter, left-aligned, so numeric order of the packed key is exactly
// lexicographic order of the word and counting needs no string allocation.
// Longer words fall back to a string-keyed Map.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir).find((f) => f.endsWith('.in')) || readdirSync(inDir)[0];
const buf = readFileSync(join(inDir, name));
const n = buf.length;

// POW32[k] = 32^k, used to left-align a packed word of length 10 - k.
const POW32 = [1, 32, 1024, 32768, 1048576, 33554432, 1073741824,
  34359738368, 1099511627776, 35184372088832, 1125899906842624];

const shortCounts = new Map(); // packed key -> count
const longCounts = new Map(); // word string -> count

let key = 0;
let len = 0;
let start = 0;
for (let i = 0; i <= n; i++) {
  const c = i < n ? buf[i] : 32;
  if (c >= 97 && c <= 122) {
    if (len === 0) start = i;
    len++;
    if (len <= 10) key = key * 32 + (c - 96);
  } else if (len > 0) {
    if (len <= 10) {
      const packed = key * POW32[10 - len];
      shortCounts.set(packed, (shortCounts.get(packed) || 0) + 1);
    } else {
      const w = buf.toString('latin1', start, i);
      longCounts.set(w, (longCounts.get(w) || 0) + 1);
    }
    key = 0;
    len = 0;
  }
}

function unpack(packed) {
  let s = '';
  let k = packed;
  // Letters sit in the high 5-bit groups; trailing zero groups are padding.
  const letters = [];
  for (let i = 0; i < 10; i++) {
    const group = Math.floor(k / POW32[9 - i]) % 32;
    if (group === 0) break;
    letters.push(group + 96);
  }
  for (const code of letters) s += String.fromCharCode(code);
  return s;
}

// Keep the best ten: count descending, then word ascending. Short words
// compare by packed key; long words only need decoding when they can place.
const top = []; // [word, count]
function consider(word, count) {
  if (top.length === 10) {
    const last = top[9];
    if (count < last[1] || (count === last[1] && word >= last[0])) return;
  }
  let i = top.length;
  while (i > 0 && (top[i - 1][1] < count ||
      (top[i - 1][1] === count && top[i - 1][0] > word))) i--;
  top.splice(i, 0, [word, count]);
  if (top.length > 10) top.pop();
}

// First find the 10th-highest count so most words never get decoded.
const counts = [];
for (const c of shortCounts.values()) counts.push(c);
for (const c of longCounts.values()) counts.push(c);
counts.sort((a, b) => b - a);
const threshold = counts.length > 10 ? counts[9] : 0;

for (const [packed, c] of shortCounts) {
  if (c >= threshold) consider(unpack(packed), c);
}
for (const [w, c] of longCounts) {
  if (c >= threshold) consider(w, c);
}

mkdirSync(outDir, { recursive: true });
const outName = name.replace(/\.in$/, '.out');
writeFileSync(join(outDir, outName),
  top.map(([w, c]) => w + ' ' + c).join('\n') + (top.length ? '\n' : ''));
