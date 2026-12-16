/** Which part of the window's page is the device's screen, and how far to enlarge it. */

export type Clip = { x: number; y: number; width: number; height: number; scale: number };

/** x and y of four corners, as DevTools gives an element's box. */
export type Quad = readonly number[];

/**
 * The clip over `quad` (in the page's CSS pixels) whose picture is `width` pixels wide. DevTools
 * takes a clip in the window's own pixels, `zoom` of them to a CSS pixel, and draws `pixelRatio`
 * picture pixels to a CSS one before the clip's scale.
 */
export function clipOf(
  quad: Quad,
  wanted: { width: number; zoom: number; pixelRatio: number },
): Clip | null {
  const xs = quad.filter((_, at) => at % 2 === 0);
  const ys = quad.filter((_, at) => at % 2 === 1);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  if (xs.length !== 4 || ys.length !== 4 || !(width > 0) || !(height > 0)) return null;
  const { zoom, pixelRatio } = wanted;
  return {
    x: left * zoom,
    y: top * zoom,
    width: width * zoom,
    height: height * zoom,
    scale: wanted.width / (width * pixelRatio),
  };
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** A PNG's size from its header; null for bytes that are no PNG. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24 || SIGNATURE.some((byte, at) => bytes[at] !== byte)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
