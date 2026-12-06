const N = 8;

// COS[u][x] = sqrt(2/N) · c(u) · cos((2x+1)·u·π / 2N), with c(0) = 1/√2 and c(u) = 1 otherwise
const COS = Array.from({ length: N }, (_, u) =>
  Float64Array.from({ length: N }, (_, x) =>
    Math.sqrt(2 / N) * (u === 0 ? Math.SQRT1_2 : 1) *
    Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N)),
  ),
);

// block: 64 values, row-major, already level-shifted (-128)
function dct8x8(block: Float64Array): Float64Array {
  const tmp = new Float64Array(64);
  const out = new Float64Array(64);

  for (let y = 0; y < N; y++) // pass 1: rows
    for (let v = 0; v < N; v++) {
      let s = 0;
      for (let x = 0; x < N; x++) s += block[y * N + x] * COS[v][x];
      tmp[y * N + v] = s;
    }

  for (let u = 0; u < N; u++) // pass 2: columns
    for (let v = 0; v < N; v++) {
      let s = 0;
      for (let y = 0; y < N; y++) s += COS[u][y] * tmp[y * N + v];
      out[u * N + v] = s; // u = vertical frequency, v = horizontal
    }

  return out;
}

// DCT over a whole plane. w and h can be any size: edges are padded by
// repeating the last row/column, so the result is pw x ph (multiples of 8).
export function dctPlane(plane: Uint8ClampedArray, w: number, h: number) {
  const pw = Math.ceil(w / N) * N;
  const ph = Math.ceil(h / N) * N;
  const coeffs = new Float64Array(pw * ph);
  const block = new Float64Array(64);

  for (let by = 0; by < ph; by += N)
    for (let bx = 0; bx < pw; bx += N) {
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const sy = Math.min(by + y, h - 1);
          const sx = Math.min(bx + x, w - 1);
          block[y * N + x] = plane[sy * w + sx] - 128;
        }

      const c = dct8x8(block);

      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++)
          coeffs[(by + y) * pw + bx + x] = c[y * N + x];
    }

  return { coeffs, pw, ph };
}

// Standard JPEG (Annex K) tables, row-major: row = vertical freq, column = horizontal freq
const LUMA_Q = [
  16, 11, 10, 16, 24, 40, 51, 61,
  12, 12, 14, 19, 26, 58, 60, 55,
  14, 13, 16, 24, 40, 57, 69, 56,
  14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77,
  24, 35, 55, 64, 81, 104, 113, 92,
  49, 64, 78, 87, 103, 121, 120, 101,
  72, 92, 95, 98, 112, 100, 103, 99,
];

const CHROMA_Q = [
  17, 18, 24, 47, 99, 99, 99, 99,
  18, 21, 26, 66, 99, 99, 99, 99,
  24, 26, 56, 99, 99, 99, 99, 99,
  47, 66, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99,
];

export function quantizePlane(
  coeffs: Float64Array,
  pw: number,
  ph: number,
  chroma: boolean,
) {
  const table = chroma ? CHROMA_Q : LUMA_Q;
  const q = new Int16Array(pw * ph);

  for (let by = 0; by < ph; by += N)
    for (let bx = 0; bx < pw; bx += N)
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const i = (by + y) * pw + bx + x;
          q[i] = Math.round(coeffs[i] / table[y * N + x]);
        }

  return { q, table, pw, ph };
}

function idct8x8(coef: Float64Array): Float64Array {
  const tmp = new Float64Array(64);
  const out = new Float64Array(64);

  for (let u = 0; u < N; u++) // pass 1: rows
    for (let x = 0; x < N; x++) {
      let s = 0;
      for (let v = 0; v < N; v++) s += coef[u * N + v] * COS[v][x];
      tmp[u * N + x] = s;
    }

  for (let y = 0; y < N; y++) // pass 2: columns
    for (let x = 0; x < N; x++) {
      let s = 0;
      for (let u = 0; u < N; u++) s += COS[u][y] * tmp[u * N + x];
      out[y * N + x] = s;
    }

  return out;
}

// Multiply each quantized value by its table entry to get approximate coefficients
export function dequantizePlane(
  q: Int16Array,
  table: number[],
  pw: number,
  ph: number,
) {
  const coeffs = new Float64Array(pw * ph);

  for (let by = 0; by < ph; by += N)
    for (let bx = 0; bx < pw; bx += N)
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const i = (by + y) * pw + bx + x;
          coeffs[i] = q[i] * table[y * N + x];
        }

  return coeffs;
}

// Inverse of dctPlane: pw x ph coefficients -> w x h pixels (padding cropped away)
export function idctPlane(
  coeffs: Float64Array,
  pw: number,
  ph: number,
  w: number,
  h: number,
) {
  const out = new Uint8ClampedArray(w * h);
  const block = new Float64Array(64);

  for (let by = 0; by < ph; by += N)
    for (let bx = 0; bx < pw; bx += N) {
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++)
          block[y * N + x] = coeffs[(by + y) * pw + bx + x];

      const px = idct8x8(block);

      for (let y = 0; y < N && by + y < h; y++)
        for (let x = 0; x < N && bx + x < w; x++)
          out[(by + y) * w + bx + x] = px[y * N + x] + 128; // undo the -128 shift
    }

  return out;
}