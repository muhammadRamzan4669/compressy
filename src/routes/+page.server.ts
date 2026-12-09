import { dctPlane, quantizePlane, type Matrix } from "#lib/server/dct.ts";
import { encodeBaselineJpeg } from "#lib/server/jpeg-encoder.ts";
import { supabase } from "#lib/server/supabase.js";
import { fail } from "@sveltejs/kit";
import sharp from "sharp";

export type CompressedResult =
  | {
      ok: true;
      url?: string;
      name: string;
      originalBytes: number;
      compressedBytes: number;
      quality: number;
      width: number;
      height: number;
    }
  | {
      ok: false;
      name: string;
      error: string;
    };

function createMatrix(rows: number, cols: number, fill = 0): Matrix {
  return Array.from({ length: rows }, () => Array<number>(cols).fill(fill));
}

async function compressAndStoreImage(
  image: File,
  quality: number,
): Promise<CompressedResult> {
  try {
    const buff = Buffer.from(await image.arrayBuffer());

    const { data: pixels, info } = await sharp(buff)
      .rotate()
      .flatten({ background: "#ffffff" })
      .toColorspace("srgb")
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width, height } = info;

    const Y = createMatrix(height, width);
    const Cb = createMatrix(height, width);
    const Cr = createMatrix(height, width);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 3;
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];

        Y[y][x] = 0.299 * r + 0.587 * g + 0.114 * b;
        Cb[y][x] = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        Cr[y][x] = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      }
    }

    // True 4:2:0 chroma subsampling (half width, half height)
    const cw = Math.ceil(width / 2);
    const ch = Math.ceil(height / 2);
    const CbSub = createMatrix(ch, cw);
    const CrSub = createMatrix(ch, cw);

    for (let cy = 0; cy < ch; cy++) {
      const y0 = cy * 2;
      const y1 = Math.min(y0 + 1, height - 1);
      for (let cx = 0; cx < cw; cx++) {
        const x0 = cx * 2;
        const x1 = Math.min(x0 + 1, width - 1);
        CbSub[cy][cx] = (Cb[y0][x0] + Cb[y0][x1] + Cb[y1][x0] + Cb[y1][x1]) / 4;
        CrSub[cy][cx] = (Cr[y0][x0] + Cr[y0][x1] + Cr[y1][x0] + Cr[y1][x1]) / 4;
      }
    }

    const dctY = dctPlane(Y, width, height, 16);
    const dctCb = dctPlane(CbSub, cw, ch, 8);
    const dctCr = dctPlane(CrSub, cw, ch, 8);

    const qY = quantizePlane(dctY.coeffs, dctY.pw, dctY.ph, false, quality);
    const qCb = quantizePlane(dctCb.coeffs, dctCb.pw, dctCb.ph, true, quality);
    const qCr = quantizePlane(dctCr.coeffs, dctCr.pw, dctCr.ph, true, quality);

    const jpegBuffer = encodeBaselineJpeg({
      width,
      height,
      qY: qY.q,
      qCb: qCb.q,
      qCr: qCr.q,
      lumaTable: qY.table,
      chromaTable: qCb.table,
    });

    const cleanName = image.name.replace(/\.[^.]+$/, "") || "image";
    const storagePath = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${cleanName}.jpg`;

    const { error: uploadError } = await supabase.storage
      .from("images")
      .upload(storagePath, jpegBuffer, { contentType: "image/jpeg" });

    if (uploadError) {
      return { ok: false, name: image.name, error: "Failed to store compressed JPEG." };
    }

    const { data: signed } = await supabase.storage
      .from("images")
      .createSignedUrl(storagePath, 3600, { download: true });

    return {
      ok: true,
      url: signed?.signedUrl,
      name: `${cleanName}.jpg`,
      originalBytes: buff.byteLength,
      compressedBytes: jpegBuffer.byteLength,
      quality,
      width,
      height,
    };
  } catch (err) {
    console.error("Compression failed for", image.name, err);
    return { ok: false, name: image.name, error: "Unsupported or corrupted image." };
  }
}

export const actions = {
  create: async function ({ request }: { request: Request }) {
    const data = await request.formData();
    const files = data
      .getAll("image")
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);

    if (files.length === 0) {
      return fail(400, { error: "Please select at least one image file." });
    }

    const rawQuality = Number(data.get("quality"));
    const quality = Number.isFinite(rawQuality)
      ? Math.max(1, Math.min(100, Math.round(rawQuality)))
      : 75;

    const results: CompressedResult[] = [];
    for (const file of files) {
      results.push(await compressAndStoreImage(file, quality));
    }

    if (files.length === 1 && !results[0].ok) {
      return fail(500, { error: results[0].error });
    }

    let totalOriginalBytes = 0;
    let totalCompressedBytes = 0;
    for (const item of results) {
      if (item.ok) {
        totalOriginalBytes += item.originalBytes;
        totalCompressedBytes += item.compressedBytes;
      }
    }

    return {
      success: true,
      results,
      totalOriginalBytes,
      totalCompressedBytes,
    };
  },
};
