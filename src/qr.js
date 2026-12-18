// QR codes made in code (no library): byte mode, error correction level M, versions 1–10 (up to 213 bytes –
// plenty for a link). qrMatrix(text) → { size, dark(row, col) }. Follows the QR standard (ISO/IEC 18004):
// data + Reed-Solomon codewords, finder/timing/alignment patterns, the mask with the lowest penalty.

// per version: [EC codewords per block, blocks in group 1, data codewords each, blocks in group 2, data codewords each]
const ECC_M = [null, [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0],
  [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

// arithmetic in GF(256) with the QR polynomial 0x11d
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
export const gfMul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
export const gfExp = (i) => EXP[i % 255];

// The n error correction codewords for `data`: the remainder of data·x^n divided by the generator polynomial.
export function rsEncode(data, n) {
  let g = [1];
  for (let i = 0; i < n; i++) {
    const ng = new Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) { ng[j] ^= g[j]; ng[j + 1] ^= gfMul(g[j], EXP[i]); }
    g = ng;
  }
  const rem = new Array(n).fill(0);
  for (const d of data) {
    const f = d ^ rem.shift();
    rem.push(0);
    for (let j = 0; j < n; j++) rem[j] ^= gfMul(g[j + 1], f);
  }
  return rem;
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

// 15 format bits: level M (00) and the mask, protected by a BCH code
export function formatBits(mask) {
  const data = mask; // level M = 00
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
function versionBits(v) {
  let rem = v;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (v << 12) | rem;
}

// The codewords in the order they are placed: data and EC blocks interleaved.
export function codewords(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1;
  for (; v <= 10; v++) {
    const [, b1, d1, b2, d2] = ECC_M[v];
    if (4 + (v < 10 ? 8 : 16) + 8 * bytes.length <= (b1 * d1 + b2 * d2) * 8) break;
  }
  if (v > 10) throw new Error('QR: text too long');
  const [ec, b1, d1, b2, d2] = ECC_M[v], cap = b1 * d1 + b2 * d2;
  const bits = [];
  const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, cap * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let p = 0; data.length < cap; p++) data.push(p % 2 ? 0x11 : 0xec);
  const blocks = [];
  for (let i = 0, k = 0; i < b1 + b2; i++) {
    const d = data.slice(k, k += i < b1 ? d1 : d2);
    blocks.push({ d, e: rsEncode(d, ec) });
  }
  const out = [];
  for (let i = 0; i < Math.max(d1, d2); i++) for (const b of blocks) if (i < b.d.length) out.push(b.d[i]);
  for (let i = 0; i < ec; i++) for (const b of blocks) out.push(b.e[i]);
  return { version: v, words: out, blocks, ec };
}

export function qrMatrix(text) {
  const { version: v, words } = codewords(text);
  const n = 17 + 4 * v;
  const m = Array.from({ length: n }, () => new Uint8Array(n)), fixed = Array.from({ length: n }, () => new Uint8Array(n));
  const set = (r, c, on) => { m[r][c] = on ? 1 : 0; fixed[r][c] = 1; };
  // finder patterns with their light border
  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const rr = r0 + r, cc = c0 + c;
      if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
      const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      set(rr, cc, ring !== 2 && ring !== 4);
    }
  }
  for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } // timing
  const al = ALIGN[v], last = al[al.length - 1];
  for (const r of al) for (const c of al) {
    if ((r === 6 && c === 6) || (r === 6 && c === last) || (r === last && c === 6)) continue; // under a finder
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
  }
  // reserve the format areas (filled in per mask) and the dark module
  for (let i = 0; i < 9; i++) { if (!fixed[8][i]) set(8, i, 0); if (!fixed[i][8]) set(i, 8, 0); }
  for (let i = 0; i < 8; i++) { set(8, n - 1 - i, 0); set(n - 1 - i, 8, 0); }
  set(n - 8, 8, 1);
  if (v >= 7) {
    const vb = versionBits(v);
    for (let i = 0; i < 18; i++) { const on = (vb >>> i) & 1, a = n - 11 + (i % 3), b = Math.floor(i / 3); set(b, a, on); set(a, b, on); }
  }
  // data in two-column zigzags from the bottom right
  let bit = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // skip the vertical timing line
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const c = right - j, r = ((right + 1) & 2) === 0 ? n - 1 - vert : vert;
      if (fixed[r][c] || bit >= words.length * 8) continue;
      m[r][c] = (words[bit >> 3] >>> (7 - (bit & 7))) & 1;
      bit++;
    }
  }
  // try all masks, keep the one with the lowest penalty
  let best = null;
  for (let k = 0; k < 8; k++) {
    const t = m.map((row) => row.slice());
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!fixed[r][c] && MASKS[k](r, c)) t[r][c] ^= 1;
    drawFormat(t, n, formatBits(k));
    const p = penalty(t, n);
    if (!best || p < best.p) best = { p, t, mask: k };
  }
  const g = best.t;
  return { size: n, version: v, mask: best.mask, dark: (r, c) => g[r][c] === 1 };
}

function drawFormat(t, n, f) {
  const b = (i) => (f >>> i) & 1;
  for (let i = 0; i < 6; i++) t[i][8] = b(i);
  t[7][8] = b(6); t[8][8] = b(7); t[8][7] = b(8);
  for (let i = 9; i < 15; i++) t[8][14 - i] = b(i);
  for (let i = 0; i < 8; i++) t[8][n - 1 - i] = b(i);
  for (let i = 8; i < 15; i++) t[n - 15 + i][8] = b(i);
  t[n - 8][8] = 1;
}

// The standard's four penalty rules: long runs, 2×2 blocks, finder-like patterns, dark/light balance.
function penalty(t, n) {
  let p = 0, dark = 0;
  const line = (get) => {
    let run = 1, s = 0, win = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) { if (get(i) === get(i - 1)) { run++; if (run === 5) s += 3; else if (run > 5) s++; } else run = 1; }
      win = ((win << 1) | get(i)) & 0x7ff;
      if (i >= 10 && (win === 0b10111010000 || win === 0b00001011101)) s += 40;
    }
    return s;
  };
  for (let r = 0; r < n; r++) { p += line((c) => t[r][c]); p += line((c) => t[c][r]); }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    dark += t[r][c];
    if (r < n - 1 && c < n - 1 && t[r][c] === t[r + 1][c] && t[r][c] === t[r][c + 1] && t[r][c] === t[r + 1][c + 1]) p += 3;
  }
  return p + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}

// Draws the code with a light border (quiet zone) of 4 modules into a square of `px` pixels at (x, y).
export function drawQR(ctx, q, x, y, px, { dark = '#0b0716', light = '#ffffff' } = {}) {
  const cells = q.size + 8, s = px / cells;
  ctx.fillStyle = light; ctx.fillRect(x, y, px, px);
  ctx.fillStyle = dark;
  for (let r = 0; r < q.size; r++) for (let c = 0; c < q.size; c++) {
    if (q.dark(r, c)) ctx.fillRect(Math.floor(x + (c + 4) * s), Math.floor(y + (r + 4) * s), Math.ceil(s), Math.ceil(s));
  }
}
