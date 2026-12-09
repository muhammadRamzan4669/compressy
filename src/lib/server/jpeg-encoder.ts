import type { Matrix } from "./dct.ts";

// Zig-zag traversal order for an 8x8 block: [row (u), col (v)]
const ZIGZAG_ORDER: readonly [number, number][] = [
  [0, 0], [0, 1], [1, 0], [2, 0], [1, 1], [0, 2], [0, 3], [1, 2],
  [2, 1], [3, 0], [4, 0], [3, 1], [2, 2], [1, 3], [0, 4], [0, 5],
  [1, 4], [2, 3], [3, 2], [4, 1], [5, 0], [6, 0], [5, 1], [4, 2],
  [3, 3], [2, 4], [1, 5], [0, 6], [0, 7], [1, 6], [2, 5], [3, 4],
  [4, 3], [5, 2], [6, 1], [7, 0], [7, 1], [6, 2], [5, 3], [4, 4],
  [3, 5], [2, 6], [1, 7], [2, 7], [3, 6], [4, 5], [5, 4], [6, 3],
  [7, 2], [7, 3], [6, 4], [5, 5], [4, 6], [3, 7], [4, 7], [5, 6],
  [6, 5], [7, 4], [7, 5], [6, 6], [5, 7], [6, 7], [7, 6], [7, 7],
];

// Standard ITU-T T.81 Annex K Huffman tables (BITS = counts for code lengths 1..16)
const STD_DC_LUM_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const STD_DC_LUM_VALS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const STD_DC_CHROM_BITS = [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
const STD_DC_CHROM_VALS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const STD_AC_LUM_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125];
const STD_AC_LUM_VALS = [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12,
  0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07,
  0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08,
  0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0,
  0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16,
  0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
  0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39,
  0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
  0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59,
  0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
  0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79,
  0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
  0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98,
  0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7,
  0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6,
  0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5,
  0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4,
  0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
  0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea,
  0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];

const STD_AC_CHROM_BITS = [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 119];
const STD_AC_CHROM_VALS = [
  0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21,
  0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71,
  0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91,
  0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0,
  0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34,
  0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26,
  0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38,
  0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48,
  0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58,
  0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68,
  0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78,
  0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
  0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96,
  0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5,
  0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4,
  0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3,
  0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2,
  0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
  0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9,
  0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];

interface HuffmanCode {
  code: number;
  length: number;
}

type HuffmanTable = HuffmanCode[]; // indexed by 8-bit symbol (0..255)

function buildHuffmanTable(bits: readonly number[], vals: readonly number[]): HuffmanTable {
  const table: HuffmanTable = new Array(256);
  let code = 0;
  let valIdx = 0;

  for (let bitLen = 1; bitLen <= 16; bitLen++) {
    const count = bits[bitLen - 1];
    for (let i = 0; i < count; i++) {
      table[vals[valIdx++]] = { code, length: bitLen };
      code++;
    }
    code <<= 1;
  }

  return table;
}

const DC_LUM_HT = buildHuffmanTable(STD_DC_LUM_BITS, STD_DC_LUM_VALS);
const DC_CHROM_HT = buildHuffmanTable(STD_DC_CHROM_BITS, STD_DC_CHROM_VALS);
const AC_LUM_HT = buildHuffmanTable(STD_AC_LUM_BITS, STD_AC_LUM_VALS);
const AC_CHROM_HT = buildHuffmanTable(STD_AC_CHROM_BITS, STD_AC_CHROM_VALS);

/** Packs variable-length bit codes MSB-first with JPEG 0xFF -> 0xFF 0x00 byte stuffing. */
class JpegBitWriter {
  private readonly out: number[] = [];
  private byteBuf = 0;
  private bitCount = 0;

  writeBits(bits: number, length: number) {
    for (let i = length - 1; i >= 0; i--) {
      this.byteBuf = (this.byteBuf << 1) | ((bits >>> i) & 1);
      this.bitCount++;
      if (this.bitCount === 8) {
        this.emitByte(this.byteBuf);
        this.byteBuf = 0;
        this.bitCount = 0;
      }
    }
  }

  private emitByte(b: number) {
    this.out.push(b);
    // Marker disambiguation: any literal 0xFF inside entropy data must be followed by 0x00
    if (b === 0xff) this.out.push(0x00);
  }

  flush(): number[] {
    if (this.bitCount > 0) {
      const remaining = 8 - this.bitCount;
      // Pad remaining bits of the final byte with 1s per ITU-T T.81
      this.writeBits((1 << remaining) - 1, remaining);
    }
    return this.out;
  }
}

function encodeSignedAmplitude(value: number): { category: number; bits: number } {
  if (value === 0) return { category: 0, bits: 0 };
  const abs = Math.abs(value);
  const category = Math.floor(Math.log2(abs)) + 1;
  const bits = value > 0 ? value : (1 << category) - 1 + value;
  return { category, bits };
}

function clampCoeff(val: number, maxAbs: number): number {
  return Math.max(-maxAbs, Math.min(maxAbs, Math.round(val)));
}

function encodeBlock(
  q: Matrix,
  bx: number,
  by: number,
  prevDc: number,
  dcTable: HuffmanTable,
  acTable: HuffmanTable,
  writer: JpegBitWriter,
): number {
  const dc = clampCoeff(q[by][bx], 2047);
  const diff = clampCoeff(dc - prevDc, 2047);
  const dcAmp = encodeSignedAmplitude(diff);
  const dcCode = dcTable[dcAmp.category];
  writer.writeBits(dcCode.code, dcCode.length);
  if (dcAmp.category > 0) writer.writeBits(dcAmp.bits, dcAmp.category);

  // Collect AC coefficients 1..63 in zig-zag order and find the last non-zero index
  const zz = new Int16Array(64);
  let lastNonZero = 0;
  for (let i = 1; i < 64; i++) {
    const [r, c] = ZIGZAG_ORDER[i];
    const v = clampCoeff(q[by + r][bx + c], 1023);
    zz[i] = v;
    if (v !== 0) lastNonZero = i;
  }

  let zeroRun = 0;
  for (let i = 1; i <= lastNonZero; i++) {
    const v = zz[i];
    if (v === 0) {
      zeroRun++;
      continue;
    }
    while (zeroRun >= 16) {
      const zrl = acTable[0xf0];
      writer.writeBits(zrl.code, zrl.length);
      zeroRun -= 16;
    }
    const amp = encodeSignedAmplitude(v);
    const symbol = (zeroRun << 4) | amp.category;
    const acCode = acTable[symbol];
    writer.writeBits(acCode.code, acCode.length);
    writer.writeBits(amp.bits, amp.category);
    zeroRun = 0;
  }

  if (lastNonZero < 63) {
    const eob = acTable[0x00];
    writer.writeBits(eob.code, eob.length);
  }

  return dc;
}

function pushU16(out: number[], value: number) {
  out.push((value >>> 8) & 0xff, value & 0xff);
}

function writeDqt(out: number[], tableId: number, table: Matrix) {
  out.push(0xff, 0xdb);
  pushU16(out, 2 + 1 + 64);
  out.push(tableId & 0x0f); // Pq=0 (8-bit precision), Tq=tableId
  for (let i = 0; i < 64; i++) {
    const [r, c] = ZIGZAG_ORDER[i];
    out.push(Math.max(1, Math.min(255, Math.round(table[r][c]))));
  }
}

function writeDht(
  out: number[],
  tableClass: 0 | 1,
  tableId: 0 | 1,
  bits: readonly number[],
  vals: readonly number[],
) {
  out.push(0xff, 0xc4);
  pushU16(out, 2 + 1 + 16 + vals.length);
  out.push((tableClass << 4) | tableId);
  for (let i = 0; i < 16; i++) out.push(bits[i]);
  for (let i = 0; i < vals.length; i++) out.push(vals[i]);
}

export interface BaselineJpegInput {
  width: number;
  height: number;
  qY: Matrix;
  qCb: Matrix;
  qCr: Matrix;
  lumaTable: Matrix;
  chromaTable: Matrix;
}

/**
 * Encodes quantized 4:2:0 DCT blocks (Y padded to 16px, Cb/Cr padded to 8px)
 * into a complete JFIF Baseline JPEG binary Buffer.
 */
export function encodeBaselineJpeg({
  width,
  height,
  qY,
  qCb,
  qCr,
  lumaTable,
  chromaTable,
}: BaselineJpegInput): Buffer {
  const bytes: number[] = [];

  // SOI
  bytes.push(0xff, 0xd8);

  // APP0 (JFIF 1.01)
  bytes.push(
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00, // "JFIF\0"
    0x01, 0x01,                   // version 1.1
    0x00,                         // aspect ratio units = none
    0x00, 0x01, 0x00, 0x01,       // Xdensity=1, Ydensity=1
    0x00, 0x00,                   // no thumbnail
  );

  // DQT (Luma id=0, Chroma id=1)
  writeDqt(bytes, 0, lumaTable);
  writeDqt(bytes, 1, chromaTable);

  // SOF0 (Baseline DCT, 8-bit, 3 components, 4:2:0)
  bytes.push(0xff, 0xc0);
  pushU16(bytes, 8 + 3 * 3);
  bytes.push(8); // precision
  pushU16(bytes, height);
  pushU16(bytes, width);
  bytes.push(3); // components
  bytes.push(1, 0x22, 0); // Y: 2x2 sampling, DQT 0
  bytes.push(2, 0x11, 1); // Cb: 1x1 sampling, DQT 1
  bytes.push(3, 0x11, 1); // Cr: 1x1 sampling, DQT 1

  // DHT (DC/AC Luma + DC/AC Chroma)
  writeDht(bytes, 0, 0, STD_DC_LUM_BITS, STD_DC_LUM_VALS);
  writeDht(bytes, 1, 0, STD_AC_LUM_BITS, STD_AC_LUM_VALS);
  writeDht(bytes, 0, 1, STD_DC_CHROM_BITS, STD_DC_CHROM_VALS);
  writeDht(bytes, 1, 1, STD_AC_CHROM_BITS, STD_AC_CHROM_VALS);

  // SOS
  bytes.push(0xff, 0xda);
  pushU16(bytes, 6 + 2 * 3);
  bytes.push(3);
  bytes.push(1, 0x00); // Y: DC 0, AC 0
  bytes.push(2, 0x11); // Cb: DC 1, AC 1
  bytes.push(3, 0x11); // Cr: DC 1, AC 1
  bytes.push(0x00, 0x3f, 0x00); // Ss=0, Se=63, Ah/Al=0

  // Entropy-coded MCUs in 4:2:0 order (16x16 luma = 4 Y blocks + 1 Cb + 1 Cr)
  const mcuCols = Math.ceil(width / 16);
  const mcuRows = Math.ceil(height / 16);
  const writer = new JpegBitWriter();
  let prevDcY = 0;
  let prevDcCb = 0;
  let prevDcCr = 0;

  for (let mr = 0; mr < mcuRows; mr++) {
    for (let mc = 0; mc < mcuCols; mc++) {
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          prevDcY = encodeBlock(
            qY,
            (mc * 2 + dx) * 8,
            (mr * 2 + dy) * 8,
            prevDcY,
            DC_LUM_HT,
            AC_LUM_HT,
            writer,
          );
        }
      }
      prevDcCb = encodeBlock(
        qCb,
        mc * 8,
        mr * 8,
        prevDcCb,
        DC_CHROM_HT,
        AC_CHROM_HT,
        writer,
      );
      prevDcCr = encodeBlock(
        qCr,
        mc * 8,
        mr * 8,
        prevDcCr,
        DC_CHROM_HT,
        AC_CHROM_HT,
        writer,
      );
    }
  }

  for (const b of writer.flush()) bytes.push(b);

  // EOI
  bytes.push(0xff, 0xd9);

  return Buffer.from(bytes);
}
