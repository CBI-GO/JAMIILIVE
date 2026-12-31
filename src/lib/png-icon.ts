// 9. NEW src/lib/png-icon.ts
/**
 * Turns an SVG into a PNG on the server (Cloudflare), so business, school and station apps get real PNG
 * home-screen icons. Android makes its app icon from a PNG; an SVG alone gives the plain Jamii icon.
 */
import { Resvg, initWasm } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm";
import font from "./fonts/poppins-bold.bin";

let ready: Promise<void> | null = null;
const start = () => (ready ??= initWasm(wasm as WebAssembly.Module).catch((e: unknown) => { ready = null; throw e; }));

/** The SVG drawn at `size` × `size` pixels, as PNG bytes. */
export async function svgToPng(svg: string, size: number): Promise<Uint8Array> {
  await start();
  const r = new Resvg(svg, { fitTo: { mode: "width", value: size }, font: { fontBuffers: [new Uint8Array(font as ArrayBuffer)], defaultFontFamily: "Poppins", loadSystemFonts: false } });
  return r.render().asPng();
}