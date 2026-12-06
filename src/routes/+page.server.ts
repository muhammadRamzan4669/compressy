import { db } from "#lib/server/db/index.ts";
import { todos } from "#lib/server/db/schema.js";
import { dctPlane, quantizePlane, dequantizePlane, idctPlane } from "#lib/server/dct.ts";
import { supabase } from "#lib/server/supabase.js";
import { fail } from "@sveltejs/kit";
import { eq } from "drizzle-orm";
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

export const actions = {
  create: async function ({ request }) {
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

    const n = width * height;

    const Y = new Uint8ClampedArray(n);
    const Cb = new Uint8ClampedArray(n);
    const Cr = new Uint8ClampedArray(n);

    for (let i = 0; i < n; i++) {
      const r = pixels[i * 3];
      const g = pixels[i * 3 + 1];
      const b = pixels[i * 3 + 2];

      Y[i] = 0.299 * r + 0.587 * g + 0.114 * b;
      Cb[i] = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      Cr[i] = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    }

    for (let y = 0; y + 1 < height; y += 2) {
      for (let x = 0; x + 1 < width; x += 2) {
        const tl = y * width + x; // top-left
        const tr = tl + 1; // top-right
        const bl = tl + width; // bottom-left
        const br = bl + 1; // bottom-right

        const avgCb = (Cb[tl] + Cb[tr] + Cb[bl] + Cb[br]) / 4;
        Cb[tl] = avgCb;
        Cb[tr] = avgCb;
        Cb[bl] = avgCb;
        Cb[br] = avgCb;

        const avgCr = (Cr[tl] + Cr[tr] + Cr[bl] + Cr[br]) / 4;
        Cr[tl] = avgCr;
        Cr[tr] = avgCr;
        Cr[bl] = avgCr;
        Cr[br] = avgCr;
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
      qY.pw, qY.ph, width, height,
    );
    const Cbr = idctPlane(
      dequantizePlane(qCb.q, qCb.table, qCb.pw, qCb.ph),
      qCb.pw, qCb.ph, width, height,
    );
    const Crr = idctPlane(
      dequantizePlane(qCr.q, qCr.table, qCr.pw, qCr.ph),
      qCr.pw, qCr.ph, width, height,
    );

    const recon = new Uint8ClampedArray(n * 3);

    for (let i = 0; i < n; i++) {
      const lum = Yr[i];
      const cb = Cbr[i] - 128;
      const cr = Crr[i] - 128;

      recon[i * 3] = lum + 1.402 * cr;
      recon[i * 3 + 1] = lum - 0.344136 * cb - 0.714136 * cr;
      recon[i * 3 + 2] = lum + 1.772 * cb;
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
