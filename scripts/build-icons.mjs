/**
 * The site icon in every form browsers, phones and Google ask for, all made
 * from the one approved logo square (public/favicon.png).
 *
 * Why: /favicon.ico and /apple-touch-icon.png did not exist, so browsers,
 * iPhones and Google got a web page instead and kept showing an OLD icon they
 * had saved before. favicon.png was also JPEG data under a .png name.
 *
 *   node scripts/build-icons.mjs           writes the files into public/
 *   node scripts/build-icons.mjs --check   fails if any is missing or wrong
 *
 * Bump ICON_VERSION (and the ?v= in index.html) whenever the logo changes, so
 * browsers fetch the new one instead of their saved copy.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export const ICON_VERSION = "2";
const PUB = join(fileURLToPath(new URL("..", import.meta.url)), "public");

/** [file, size] — PNGs on the logo's own black square. */
export const PNGS = [
  ["favicon.png", 512],
  ["favicon-32x32.png", 32],
  ["favicon-16x16.png", 16],
  ["apple-touch-icon.png", 180],
  ["icon-192.png", 192],
  ["icon-512.png", 512],
];
export const ICO_SIZES = [16, 32, 48];

/** A .ico holding PNG images (every browser since 2007 reads these). */
export function makeIco(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, e); head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt8(0, e + 2); head.writeUInt8(0, e + 3);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.data)]);
}

/** Reads a .ico's directory: [{ size, bytes, png }] */
export function readIco(buf) {
  if (buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) return [];
  const n = buf.readUInt16LE(4);
  return Array.from({ length: n }, (_, i) => {
    const e = 6 + 16 * i, size = buf.readUInt8(e) || 256, len = buf.readUInt32LE(e + 8), off = buf.readUInt32LE(e + 12);
    return { size, bytes: len, png: buf.subarray(off, off + 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) };
  });
}

async function build() {
  // The approved square; flattened so no size can come out transparent.
  const src = await sharp(readFileSync(join(PUB, "favicon.png"))).flatten({ background: "#000000" }).png().toBuffer();
  const out = (s) => sharp(src).resize(s, s, { fit: "cover", kernel: "lanczos3" }).png({ compressionLevel: 9, palette: s >= 64, quality: 90 }).toBuffer();
  for (const [file, size] of PNGS) writeFileSync(join(PUB, file), await out(size));
  writeFileSync(join(PUB, "favicon.ico"), makeIco(await Promise.all(ICO_SIZES.map(async (size) => ({ size, data: await out(size) })))));
  console.log(`wrote ${PNGS.length} PNG icons and favicon.ico (${ICO_SIZES.join("/")})`);
}

async function check() {
  const bad = [];
  for (const [file, size] of PNGS) {
    const p = join(PUB, file);
    if (!existsSync(p)) { bad.push(`${file} missing`); continue; }
    const m = await sharp(p).metadata();
    if (m.format !== "png" || m.width !== size || m.height !== size) bad.push(`${file} is ${m.format} ${m.width}x${m.height}, want png ${size}x${size}`);
  }
  const ico = existsSync(join(PUB, "favicon.ico")) ? readIco(readFileSync(join(PUB, "favicon.ico"))) : [];
  if (ico.map((x) => x.size).join() !== ICO_SIZES.join() || !ico.every((x) => x.png)) bad.push(`favicon.ico has ${JSON.stringify(ico)}`);
  console.log(bad.length ? bad.join("\n") : "icons up to date");
  return bad;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes("--check")) process.exit((await check()).length ? 1 : 0);
  await build();
}
export { check as checkIcons };
