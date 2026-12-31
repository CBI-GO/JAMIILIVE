/** Looks, colour and finishing touches shared by the image and video editors. Everything runs on the device. */

export const ADJUST0 = { brightness: 100, contrast: 100, saturate: 100, exposure: 0, hue: 0, warmth: 0, tint: 0, blur: 0, sharpen: 0, grain: 0, sepia: 0, grayscale: 0, vignette: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, fade: 0, vibrance: 0, clarity: 0 };
export const PRESETS = {
  none: {}, vivid: { saturate: 140, contrast: 112 }, warm: { warmth: 28, saturate: 110 }, cool: { warmth: -28, saturate: 96 }, mono: { grayscale: 100, contrast: 115 },
  vintage: { sepia: 40, contrast: 92, brightness: 104, vignette: 35, grain: 18 }, drama: { contrast: 145, saturate: 85, vignette: 45 }, fade: { contrast: 84, brightness: 108, saturate: 80 },
  film: { contrast: 108, saturate: 90, warmth: 10, grain: 22, vignette: 20 }, noir: { grayscale: 100, contrast: 150, vignette: 50 }, golden: { warmth: 35, saturate: 120, brightness: 106 },
  bright: { exposure: 18, contrast: 104, saturate: 108 },
  matte: { fade: 30, contrast: 92, vibrance: 15 }, hdr: { shadows: 45, highlights: -40, clarity: 40, vibrance: 25 }, nairobi: { warmth: 18, vibrance: 30, shadows: 15, contrast: 108 },
  portrait: { shadows: 20, highlights: -15, warmth: 8, vibrance: 10, clarity: -10 },
};
export const PRESET_NAMES = Object.keys(PRESETS);
export const withPreset = (name) => ({ ...ADJUST0, ...(PRESETS[name] || {}) });

export const SLIDERS = [
  ['exposure', 'Exposure', -60, 60], ['brightness', 'Brightness', 30, 180], ['contrast', 'Contrast', 30, 200], ['saturate', 'Saturation', 0, 250],
  ['warmth', 'Warmth', -60, 60], ['tint', 'Tint', -60, 60], ['hue', 'Hue', -180, 180], ['sharpen', 'Sharpen', 0, 100], ['grain', 'Grain', 0, 100],
  ['highlights', 'Highlights', -100, 100], ['shadows', 'Shadows', -100, 100], ['whites', 'Whites', -100, 100], ['blacks', 'Blacks', -100, 100],
  ['vibrance', 'Vibrance', -100, 100], ['clarity', 'Clarity', -100, 100], ['fade', 'Fade', 0, 100], ['vignette', 'Vignette', 0, 100], ['blur', 'Blur', 0, 20], ['sepia', 'Old photo', 0, 100], ['grayscale', 'Black & white', 0, 100],
];

export const filterOf = (a = ADJUST0) => {
  const x = { ...ADJUST0, ...a };
  return `brightness(${Math.round(x.brightness * (1 + x.exposure / 100))}%) contrast(${x.contrast}%) saturate(${x.saturate}%) hue-rotate(${x.hue}deg) blur(${x.blur}px) sepia(${x.sepia}%) grayscale(${x.grayscale}%)`;
};

let noise = null;
function grainPattern(ctx) {
  if (!noise) {
    noise = document.createElement('canvas'); noise.width = noise.height = 128;
    const c = noise.getContext('2d'), d = c.createImageData(128, 128);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    c.putImageData(d, 0, 0);
  }
  return ctx.createPattern(noise, 'repeat');
}

/** A tone curve as a 256-step table: highlights, shadows, whites, blacks and fade (lifted blacks). */
function toneTable(v) {
  const t = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    let x = i / 255;
    const sh = (1 - x) ** 2 * x * 2.2, hi = x ** 2 * (1 - x) * 2.2;            // weights that peak in the darks / brights
    x += (v.shadows / 100) * sh + (v.highlights / 100) * hi;
    x += (v.whites / 100) * 0.25 * x ** 4 + (v.blacks / 100) * 0.25 * (1 - x) ** 4;
    x = (v.fade / 100) * 0.18 + x * (1 - (v.fade / 100) * 0.18);
    t[i] = Math.round(Math.min(1, Math.max(0, x)) * 255);
  }
  return t;
}
/** Pixel work the browser filters cannot do: tone curve, vibrance (lifts dull colours more than bright ones) and clarity. */
function pixels(ctx, v, x, y, w, h) {
  if (!(v.highlights || v.shadows || v.whites || v.blacks || v.fade || v.vibrance || v.clarity)) return;
  x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y)); w = Math.min(ctx.canvas.width - x, Math.round(w)); h = Math.min(ctx.canvas.height - y, Math.round(h));
  if (w < 1 || h < 1) return;
  let img; try { img = ctx.getImageData(x, y, w, h); } catch { return; } // a picture from elsewhere that the browser will not let us read
  const d = img.data, T = toneTable(v), vib = v.vibrance / 100;
  let blur = null;
  if (v.clarity) { const c = document.createElement('canvas'); c.width = Math.max(1, w >> 3); c.height = Math.max(1, h >> 3); const g = c.getContext('2d'); g.drawImage(ctx.canvas, x, y, w, h, 0, 0, c.width, c.height); const b = document.createElement('canvas'); b.width = w; b.height = h; const bg = b.getContext('2d'); bg.imageSmoothingQuality = 'high'; bg.drawImage(c, 0, 0, w, h); blur = bg.getImageData(0, 0, w, h).data; }
  const cl = v.clarity / 100 * 0.6;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2];
    if (blur) { const l = (r + g + b) / 3, mid = 1 - Math.abs(l - 128) / 128; r += (r - blur[i]) * cl * mid; g += (g - blur[i + 1]) * cl * mid; b += (b - blur[i + 2]) * cl * mid; }
    if (vib) { const mx = Math.max(r, g, b), avg = (r + g + b) / 3, amt = vib * (1 - (mx - Math.min(r, g, b)) / 255) * 1.4; r += (r - avg) * amt; g += (g - avg) * amt; b += (b - avg) * amt; }
    d[i] = T[Math.max(0, Math.min(255, r | 0))]; d[i + 1] = T[Math.max(0, Math.min(255, g | 0))]; d[i + 2] = T[Math.max(0, Math.min(255, b | 0))];
  }
  ctx.putImageData(img, x, y);
}

/** Tone, vibrance and clarity, then warmth, tint, grain and vignette on top of what is already drawn in (x, y, w, h). */
export function finish(ctx, a, x, y, w, h) {
  const v = { ...ADJUST0, ...a };
  pixels(ctx, v, x, y, w, h);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.globalCompositeOperation = 'source-atop';
  if (v.warmth) { ctx.globalAlpha = Math.abs(v.warmth) / 160; ctx.fillStyle = v.warmth > 0 ? '#FF8A1F' : '#1F7BFF'; ctx.fillRect(x, y, w, h); }
  if (v.tint) { ctx.globalAlpha = Math.abs(v.tint) / 200; ctx.fillStyle = v.tint > 0 ? '#FF2FB3' : '#2FD27A'; ctx.fillRect(x, y, w, h); }
  if (v.grain) { ctx.globalAlpha = v.grain / 400; ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = grainPattern(ctx); ctx.fillRect(x, y, w, h); ctx.globalCompositeOperation = 'source-atop'; }
  if (v.vignette) {
    ctx.globalAlpha = 1;
    const g = ctx.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.28, x + w / 2, y + h / 2, Math.max(w, h) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${v.vignette / 100})`);
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

/** Sharpen a canvas in place (unsharp 3×3). amount 0–100. */
export function sharpen(canvas, amount) {
  if (!amount) return canvas;
  const c = canvas.getContext('2d'), { width: W, height: H } = canvas, src = c.getImageData(0, 0, W, H), out = c.createImageData(W, H), s = src.data, o = out.data, k = amount / 100;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    for (let ch = 0; ch < 3; ch++) {
      const up = y > 0 ? s[i - W * 4 + ch] : s[i + ch], dn = y < H - 1 ? s[i + W * 4 + ch] : s[i + ch], lf = x > 0 ? s[i - 4 + ch] : s[i + ch], rt = x < W - 1 ? s[i + 4 + ch] : s[i + ch];
      o[i + ch] = Math.max(0, Math.min(255, s[i + ch] + k * (4 * s[i + ch] - up - dn - lf - rt)));
    }
    o[i + 3] = s[i + 3];
  }
  c.putImageData(out, 0, 0);
  return canvas;
}

/** Ready-made canvas sizes (pixels). */
export const CANVAS = {
  instagram_post: ['Instagram post', 1080, 1080], instagram_portrait: ['Instagram portrait', 1080, 1350], instagram_story: ['Story / Reel / Status', 1080, 1920],
  whatsapp_status: ['WhatsApp status', 1080, 1920], facebook_post: ['Facebook post', 1200, 630], facebook_cover: ['Facebook cover', 1640, 624],
  youtube_thumbnail: ['YouTube thumbnail', 1280, 720], a4_flyer: ['A4 flyer', 1240, 1754], poster: ['Poster', 1800, 2400],
  business_card: ['Business card', 1050, 600], logo: ['Logo', 1000, 1000], banner: ['Web banner', 1920, 600],
};
export const FONTS = ['Poppins', 'Montserrat', 'Inter', 'Georgia', 'Times New Roman', 'Impact', 'Arial Black', 'Courier New', 'Trebuchet MS', 'Brush Script MT', 'Comic Sans MS'];
export const STICKERS = ['🔥', '⭐', '💯', '🎉', '❤️', '😍', '😂', '👍', '🙏', '👏', '🛒', '💸', '🏷️', '🆕', '✅', '📍', '☕', '🍔', '🎁', '⚡', '🇰🇪', '🦁', '🌍', '🎵', '📢', '💡', '🚀', '👑', '🌟', '💥', '🎂', '🥳', '⚽', '🏆', '📞', '🕐'];
export const COLORS = ['#FFFFFF', '#000000', '#15213B', '#F26A12', '#E50914', '#DB2777', '#7C3AED', '#2563EB', '#0EA371', '#15803D', '#F59E0B', '#FACC15', '#9CA3AF'];
export const RATIOS = { free: null, '1:1': 1, '4:5': 4 / 5, '3:4': 3 / 4, '2:3': 2 / 3, '9:16': 9 / 16, '16:9': 16 / 9 };

export const loadImage = (src) => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('That picture could not be opened')); i.src = src; });
export const fileUrl = (f) => URL.createObjectURL(f);
export const uid = () => Math.random().toString(36).slice(2, 10);