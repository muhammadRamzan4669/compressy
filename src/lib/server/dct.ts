export type Matrix = number[][]; // [row][col] = [y][x]

const N = 8;

function createMatrix(rows: number, cols: number, fill = 0): Matrix {
  return Array.from({ length: rows }, () => Array<number>(cols).fill(fill));
}

// COS[u][x] = sqrt(2/N) * c(u) * cos((2x+1)*u*pi / 2N), with c(0) = 1/sqrt(2) and c(u) = 1 otherwise
const COS: Matrix = Array.from({ length: N }, (_, u) =>
  Array.from(
    { length: N },
    (_, x) =>
      Math.sqrt(2 / N) *
      (u === 0 ? Math.SQRT1_2 : 1) *
      Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N)),
  ),
);

// block: 8x8 values, already level-shifted (-128)
function dct8x8(block: Matrix): Matrix {
  const tmp = createMatrix(N, N);
  const out = createMatrix(N, N);

  for (let y = 0; y < N; y++)
    // pass 1: rows
    for (let v = 0; v < N; v++) {
      let s = 0;
      for (let x = 0; x < N; x++) s += block[y][x] * COS[v][x];
      tmp[y][v] = s;
    }

  for (let u = 0; u < N; u++)
    // pass 2: columns
    for (let v = 0; v < N; v++) {
      let s = 0;
      for (let y = 0; y < N; y++) s += COS[u][y] * tmp[y][v];
      out[u][v] = s; // u = vertical frequency, v = horizontal
    }

  return out;
}

// DCT over a whole plane. w and h can be any size: edges are padded by
// repeating the last row/column, so the result is pw x ph (multiples of align).
export function dctPlane(plane: Matrix, w: number, h: number, align = N) {
  const pw = Math.ceil(w / align) * align;
  const ph = Math.ceil(h / align) * align;
  const coeffs = createMatrix(ph, pw);

  for (let by = 0; by < ph; by += N)
    for (let bx = 0; bx < pw; bx += N) {
      const block = createMatrix(N, N);

      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const sy = Math.min(by + y, h - 1);
          const sx = Math.min(bx + x, w - 1);
          block[y][x] = plane[sy][sx] - 128;
        }

      const c = dct8x8(block);

      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) coeffs[by + y][bx + x] = c[y][x];
    }

  return { coeffs, pw, ph };
}

// Standard JPEG (Annex K) tables, row-major: row = vertical freq, column = horizontal freq
export const LUMA_Q: Matrix = [
  [16, 11, 10, 16, 24, 40, 51, 61],
  [12, 12, 14, 19, 26, 58, 60, 55],
  [14, 13, 16, 24, 40, 57, 69, 56],
  [14, 17, 22, 29, 51, 87, 80, 62],
  [18, 22, 37, 56, 68, 109, 103, 77],
  [24, 35, 55, 64, 81, 104, 113, 92],
  [49, 64, 78, 87, 103, 121, 120, 101],
  [72, 92, 95, 98, 112, 100, 103, 99],
];

export const CHROMA_Q: Matrix = [
  [17, 18, 24, 47, 99, 99, 99, 99],
  [18, 21, 26, 66, 99, 99, 99, 99],
  [24, 26, 56, 99, 99, 99, 99, 99],
  [47, 66, 99, 99, 99, 99, 99, 99],
  [99, 99, 99, 99, 99, 99, 99, 99],
  [99, 99, 99, 99, 99, 99, 99, 99],
  [99, 99, 99, 99, 99, 99, 99, 99],
  [99, 99, 99, 99, 99, 99, 99, 99],
];

/** Scale a JPEG quantization matrix using the standard IJG quality curve (1..100). */
export function scaleQuantTable(base: Matrix, quality: number): Matrix {
  const q = Math.max(1, Math.min(100, Math.round(quality)));
  const scale = q < 50 ? 5000 / q : 200 - 2 * q;
  return base.map((row) =>
    row.map((val) =>
      Math.max(1, Math.min(255, Math.floor((val * scale + 50) / 100))),
    ),
  );
}

export function quantizePlane(
  coeffs: Matrix,
  pw: number,
  ph: number,
  chroma: boolean,
  quality = 50,
) {
  const table = scaleQuantTable(chroma ? CHROMA_Q : LUMA_Q, quality);
  const q = createMatrix(ph, pw);

  for (let by = 0; by < ph; by += N)
    for (let bx = 0; bx < pw; bx += N)
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          q[by + y][bx + x] = Math.round(coeffs[by + y][bx + x] / table[y][x]);
        }

  return { q, table, pw, ph };
}

function idct8x8(coef: Matrix): Matrix {
  const tmp = createMatrix(N, N);
  const out = createMatrix(N, N);

  for (let u = 0; u < N; u++)
    // pass 1: rows
    for (let x = 0; x < N; x++) {
      let s = 0;
      for (let v = 0; v < N; v++) s += coef[u][v] * COS[v][x];
      tmp[u][x] = s;
    }

  for (let y = 0; y < N; y++)
    // pass 2: columns
    for (let x = 0; x < N; x++) {
      let s = 0;
      for (let u = 0; u < N; u++) s += COS[u][y] * tmp[u][x];
      out[y][x] = s;
    }

  return out;
}

// Multiply each quantized value by its table entry to get approximate coefficients
export function dequantizePlane(
  q: Matrix,
  table: Matrix,
  pw: number,
  ph: number,
) {
  const coeffs = createMatrix(ph, pw);

  for (let by = 0; by < ph; by += N)
    for (let bx = 0; bx < pw; bx += N)
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++)
          coeffs[by + y][bx + x] = q[by + y][bx + x] * table[y][x];

  return coeffs;
}

function clampByte(value: number) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

// Inverse of dctPlane: pw x ph coefficients -> w x h pixels (padding cropped away)
export function idctPlane(
  coeffs: Matrix,
  pw: number,
  ph: number,
  w: number,
  h: number,
) {
  const out = createMatrix(h, w);

  for (let by = 0; by < ph; by += N)
    for (let bx = 0; bx < pw; bx += N) {
      const block = createMatrix(N, N);

      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) block[y][x] = coeffs[by + y][bx + x];

      const px = idct8x8(block);

      for (let y = 0; y < N && by + y < h; y++)
        for (let x = 0; x < N && bx + x < w; x++)
          out[by + y][bx + x] = clampByte(px[y][x] + 128); // undo the -128 shift
    }

  return out;
}
