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