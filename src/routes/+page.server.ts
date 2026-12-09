import {
  dctPlane,
  quantizePlane,
  dequantizePlane,
  idctPlane,
  type Matrix,
} from "#lib/server/dct.ts";
import { supabase } from "#lib/server/supabase.js";
import sharp from "sharp";

const OUTPUT_FORMATS = {
  jpeg: { ext: "jpg", mime: "image/jpeg" },
  png: { ext: "png", mime: "image/png" },
  webp: { ext: "webp", mime: "image/webp" },
  gif: { ext: "gif", mime: "image/gif" },
  tiff: { ext: "tiff", mime: "image/tiff" },
  avif: { ext: "avif", mime: "image/avif" },
} as const;

type OutputFormat = keyof typeof OUTPUT_FORMATS;

function createMatrix(rows: number, cols: number, fill = 0): Matrix {
  return Array.from({ length: rows }, () => Array<number>(cols).fill(fill));
}

export const actions = {
  create: async function ({ request }: { request: Request }) {
    const data = await request.formData();

    const image = data.get("image");

    if (!(image instanceof File)) return;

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

    for (let y = 0; y + 1 < height; y += 2) {
      for (let x = 0; x + 1 < width; x += 2) {
        const avgCb =
          (Cb[y][x] + Cb[y][x + 1] + Cb[y + 1][x] + Cb[y + 1][x + 1]) / 4;
        Cb[y][x] = avgCb;
        Cb[y][x + 1] = avgCb;
        Cb[y + 1][x] = avgCb;
        Cb[y + 1][x + 1] = avgCb;

        const avgCr =
          (Cr[y][x] + Cr[y][x + 1] + Cr[y + 1][x] + Cr[y + 1][x + 1]) / 4;
        Cr[y][x] = avgCr;
        Cr[y][x + 1] = avgCr;
        Cr[y + 1][x] = avgCr;
        Cr[y + 1][x + 1] = avgCr;
      }
    }

    const dctY = dctPlane(Y, width, height);
    const dctCb = dctPlane(Cb, width, height);
    const dctCr = dctPlane(Cr, width, height);

    const qY = quantizePlane(dctY.coeffs, dctY.pw, dctY.ph, false);
    const qCb = quantizePlane(dctCb.coeffs, dctCb.pw, dctCb.ph, true);
    const qCr = quantizePlane(dctCr.coeffs, dctCr.pw, dctCr.ph, true);

    const Yr = idctPlane(
      dequantizePlane(qY.q, qY.table, qY.pw, qY.ph),
      qY.pw,
      qY.ph,
      width,
      height,
    );
    const Cbr = idctPlane(
      dequantizePlane(qCb.q, qCb.table, qCb.pw, qCb.ph),
      qCb.pw,
      qCb.ph,
      width,
      height,
    );
    const Crr = idctPlane(
      dequantizePlane(qCr.q, qCr.table, qCr.pw, qCr.ph),
      qCr.pw,
      qCr.ph,
      width,
      height,
    );

    const recon = new Uint8ClampedArray(width * height * 3);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 3;
        const lum = Yr[y][x];
        const cb = Cbr[y][x] - 128;
        const cr = Crr[y][x] - 128;

        recon[i] = lum + 1.402 * cr;
        recon[i + 1] = lum - 0.344136 * cb - 0.714136 * cr;
        recon[i + 2] = lum + 1.772 * cb;
      }
    }

    const detected = (await sharp(buff).metadata()).format;

    const outFormat: OutputFormat =
      detected && detected in OUTPUT_FORMATS
        ? (detected as OutputFormat)
        : "png";

    const { ext, mime } = OUTPUT_FORMATS[outFormat];

    const reconBuffer = await sharp(recon, {
      raw: { width, height, channels: 3 },
    })
      .toFormat(outFormat, { quality: 90 })
      .toBuffer();

    const base = `${Date.now()}-${image.name.replace(/\.[^.]+$/, "")}`;

    const { error: reconError } = await supabase.storage
      .from("images")
      .upload(`${base}-recon.${ext}`, reconBuffer, { contentType: mime });

    const { data: signed } = await supabase.storage
      .from("images")
      .createSignedUrl(`${base}-recon.${ext}`, 3600, { download: true });

    return {
      success: true,
      url: signed?.signedUrl,
      name: `${image.name}-recon.${ext}`,
    };
  },
};
