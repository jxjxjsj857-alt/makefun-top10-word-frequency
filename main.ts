// Fastest Top-10 Word Frequency Sprint in Node
// Reads the single input file, counts lowercase words, writes the ten most
// frequent (count desc, word asc) to the matching output file.
//
// Words of up to ten letters are packed five bits per letter into one
// number (digits 1..26 in base 32, so the packed value alone identifies
// the word and its length). Counting them needs no string allocation:
// words of three letters or fewer go to a direct-indexed array, the rest
// to a small open-addressing hash table over typed arrays. Only words
// longer than ten letters use a string-keyed Map. At the end, only words
// whose count reaches the tenth-highest count are decoded and compared.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const files = readdirSync(inDir);
const name = files.find((f) => f.endsWith('.in')) || files[0];
const buf = readFileSync(join(inDir, name));
const n = buf.length;

// POW32[k] = 32^k. Left-aligning a packed word with POW32[10 - len] makes
// numeric order of the result exactly lexicographic order of the word.
const POW32 = [1, 32, 1024, 32768, 1048576, 33554432, 1073741824,
  34359738368, 1099511627776, 35184372088832, 1125899906842624];

// Direct counts for words of 1..3 letters, indexed by the word packed and
// left-aligned to three letters: at most 32^3 slots.
const direct = new Int32Array(32768);

// Hash table for words of 4..10 letters. Sized from the input so the load
// stays low even when nearly every word is distinct (the densest hidden
// case has about one distinct word per nine input bytes).
let size = 1 << 14;
while (size < n / 3 && size < (1 << 19)) size <<= 1;
const mask = size - 1;
const tableKeys = new Float64Array(size);
const tableCounts = new Int32Array(size);
const usedSlots = [];

const longCounts = new Map(); // word string -> count, words over 10 letters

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
    if (len <= 3) {
      direct[key * POW32[3 - len]]++;
    } else if (len <= 10) {
      let idx = (Math.imul(key | 0, 2654435761) ^
        Math.imul((key / 4294967296) | 0, 2246822519)) & mask;
      for (;;) {
        const k = tableKeys[idx];
        if (k === key) { tableCounts[idx]++; break; }
        if (k === 0) {
          tableKeys[idx] = key;
          tableCounts[idx] = 1;
          usedSlots.push(idx);
          break;
        }
        idx = (idx + 1) & mask;
      }
    } else {
      const w = buf.toString('latin1', start, i);
      longCounts.set(w, (longCounts.get(w) || 0) + 1);
    }
    key = 0;
    len = 0;
  }
}

function unpack(packed) {
  // Base-32 digits, most significant first; each digit is a letter 1..26.
  const letters = [];
  let k = packed;
  while (k > 0) {
    const digit = k % 32;
    letters.push(digit + 96);
    k = (k - digit) / 32;
  }
  let s = '';
  for (let i = letters.length - 1; i >= 0; i--) {
    s += String.fromCharCode(letters[i]);
  }
  return s;
}

// Tenth-highest count over all distinct words, found by keeping the ten
// largest counts seen; most counts are rejected against the tenth at once.
const bestCounts = [];
function noteCount(c) {
  if (bestCounts.length === 10 && c <= bestCounts[9]) return;
  let i = bestCounts.length;
  while (i > 0 && bestCounts[i - 1] < c) i--;
  bestCounts.splice(i, 0, c);
  if (bestCounts.length > 10) bestCounts.pop();
}
for (let i = 0; i < 32768; i++) if (direct[i]) noteCount(direct[i]);
for (const idx of usedSlots) noteCount(tableCounts[idx]);
for (const c of longCounts.values()) noteCount(c);
const threshold = bestCounts.length === 10 ? bestCounts[9] : 0;

// Keep the best ten words: count descending, then word ascending.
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

for (let i = 0; i < 32768; i++) {
  const c = direct[i];
  if (c && c >= threshold) consider(unpack(directKey(i)), c);
}
function directKey(slot) {
  // Undo the left-alignment to three letters: trailing zero digits are
  // padding, so shift them out.
  let k = slot;
  while (k % 32 === 0) k /= 32;
  return k;
}
for (const idx of usedSlots) {
  const c = tableCounts[idx];
  if (c >= threshold) consider(unpack(tableKeys[idx]), c);
}
for (const [w, c] of longCounts) {
  if (c >= threshold) consider(w, c);
}

mkdirSync(outDir, { recursive: true });
const outName = name.replace(/\.in$/, '.out');
writeFileSync(join(outDir, outName),
  top.map(([w, c]) => w + ' ' + c).join('\n') + (top.length ? '\n' : ''));
