// 7. NEW src/lib/assets.d.ts
/** Files that Cloudflare loads as modules (see src/lib/png-icon.ts). */
declare module "*.bin" { const data: ArrayBuffer; export default data; }
declare module "*.wasm" { const mod: WebAssembly.Module; export default mod; }