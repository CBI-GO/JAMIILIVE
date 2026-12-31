/**
 * Document conversions, all on the device:
 *   open   Word (.docx) · PDF (text, with headings and paragraphs found from font sizes) · text · Markdown · HTML · CSV
 *   save   Word (.docx: headings, bold/italic/underline/colour, lists, tables, pictures, links) · PDF (A4 or Letter,
 *          margins, the same styles, tables and pictures, page numbers) · text · Markdown · HTML
 *   PDF → Word "exact look": every page as a picture, for forms and designed pages.
 */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function pdfjs() {
  const lib = await import('pdfjs-dist');
  lib.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  return lib;
}

// ---------------- opening ----------------
export async function openFile(file) {
  const name = file.name.replace(/\.[^.]+$/, ''), ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'docx') {
    const mammoth = (await import('mammoth/mammoth.browser.js')).default ?? (await import('mammoth/mammoth.browser.js'));
    const r = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { convertImage: mammoth.images.imgElement((img) => img.read('base64').then((b) => ({ src: `data:${img.contentType};base64,${b}` }))) });
    return { name, html: r.value || '<p></p>' };
  }
  if (ext === 'pdf') return { name, html: await pdfToHtml(await file.arrayBuffer()) };
  if (ext === 'md' || ext === 'markdown') return { name, html: mdToHtml(await file.text()) };
  if (ext === 'html' || ext === 'htm') { const d = new DOMParser().parseFromString(await file.text(), 'text/html'); d.querySelectorAll('script,style,iframe,object').forEach((x) => x.remove()); return { name, html: d.body.innerHTML }; }
  if (ext === 'csv') { const rows = (await file.text()).trim().split(/\r?\n/).map((l) => l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, ''))); return { name, html: `<table>${rows.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join('')}</tr>`).join('')}</table>` }; }
  if (ext === 'doc') throw new Error('Old .doc files cannot be opened here. In Word, save it as .docx first (File → Save as → Word Document).');
  return { name, html: (await file.text()).split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('') };
}

/** PDF to editable text: lines, paragraphs, headings (bigger letters) and bullet points. */
export async function pdfToHtml(buf) {
  const lib = await pdfjs(), pdf = await lib.getDocument({ data: new Uint8Array(buf).slice() }).promise, blocks = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n), tc = await page.getTextContent(), lines = [];
    for (const it of tc.items) {
      if (!('str' in it)) continue;
      const size = Math.round(Math.hypot(it.transform[2], it.transform[3]) * 10) / 10, x = it.transform[4], y = it.transform[5];
      const bold = /bold|black|heavy/i.test(it.fontName) || /bold/i.test(tc.styles?.[it.fontName]?.fontFamily || '');
      let line = lines.find((l) => Math.abs(l.y - y) < Math.max(2, size * 0.35));
      if (!line) { line = { y, size, items: [] }; lines.push(line); }
      line.items.push({ x, str: it.str, w: it.width, bold }); line.size = Math.max(line.size, size);
    }
    lines.sort((a, b) => b.y - a.y);
    for (const l of lines) {
      l.items.sort((a, b) => a.x - b.x);
      let text = '', end = null;
      for (const it of l.items) { if (end != null && it.x - end > l.size * 0.25 && !text.endsWith(' ')) text += ' '; text += it.str; end = it.x + it.w; }
      l.text = text.replace(/\s+/g, ' ').trim(); l.bold = l.items.every((i) => i.bold || !i.str.trim());
    }
    blocks.push(...lines.filter((l) => l.text).map((l) => ({ ...l, page: n })), { pageBreak: true });
  }
  const sizes = blocks.filter((b) => b.text).map((b) => b.size).sort((a, b) => a - b), body = sizes[Math.floor(sizes.length / 2)] || 11;
  let html = '', para = [], list = null, prev = null;
  const flush = () => { if (para.length) { html += `<p>${esc(para.join(' '))}</p>`; para = []; } };
  const endList = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const b of blocks) {
    if (b.pageBreak) { flush(); endList(); prev = null; continue; }
    const h = b.size >= body * 1.6 ? 1 : b.size >= body * 1.3 ? 2 : b.size >= body * 1.12 || (b.bold && b.text.length < 80 && !/[.,;]$/.test(b.text)) ? 3 : 0;
    const bullet = /^([•·▪●◦\-–*]|\d+[.)])\s+/.exec(b.text);
    if (h) { flush(); endList(); html += `<h${h}>${esc(b.text)}</h${h}>`; prev = b; continue; }
    if (bullet) { flush(); const kind = /\d/.test(bullet[1]) ? 'ol' : 'ul'; if (list !== kind) { endList(); html += `<${kind}>`; list = kind; } html += `<li>${esc(b.text.slice(bullet[0].length))}</li>`; prev = b; continue; }
    const gap = prev ? prev.y - b.y : 0;
    if (prev && (gap > b.size * 1.9 || Math.abs(prev.size - b.size) > 0.6)) flush();
    endList();
    if (para.length && /-$/.test(para[para.length - 1])) para[para.length - 1] = para[para.length - 1].slice(0, -1) + b.text; else para.push(b.text);
    prev = b;
  }
  flush(); endList();
  return html || '<p>(No text was found. This PDF may be a scan — use “Exact look” or ask Quick AI to read a photo of it.)</p>';
}

/** Every PDF page as a picture (data URLs), for previews, "exact look" Word files and PDF → images. */
export async function pdfPages(buf, scale = 1.6, max = 200) {
  const lib = await pdfjs(), pdf = await lib.getDocument({ data: new Uint8Array(buf).slice() }).promise, out = [];
  for (let n = 1; n <= Math.min(pdf.numPages, max); n++) {
    const page = await pdf.getPage(n), vp = page.getViewport({ scale }), c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp, canvas: c }).promise;
    out.push({ n, url: c.toDataURL('image/jpeg', 0.88), w: vp.width / scale, h: vp.height / scale });
  }
  return out;
}

// ---------------- Markdown ----------------
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>').replace(/_(.+?)_/g, '<em>$1</em>').replace(/`(.+?)`/g, '<code>$1</code>').replace(/\[(.+?)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
export function mdToHtml(md) {
  const lines = String(md).replace(/\r/g, '').split('\n'), out = [];
  let list = null, para = [];
  const flush = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } }, end = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], t = l.trim();
    if (!t) { flush(); end(); continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(t); if (h) { flush(); end(); out.push(`<h${Math.min(3, h[1].length)}>${inline(h[2])}</h${Math.min(3, h[1].length)}>`); continue; }
    if (/^(-{3,}|\*{3,})$/.test(t)) { flush(); end(); out.push('<hr>'); continue; }
    if (t.startsWith('|') && lines[i + 1]?.trim().match(/^\|?\s*:?-{2,}/)) {
      flush(); end(); const cells = (x) => x.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
      let html = `<table><tr>${cells(t).map((c) => `<th>${c}</th>`).join('')}</tr>`; i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) { html += `<tr>${cells(lines[i]).map((c) => `<td>${c}</td>`).join('')}</tr>`; i++; }
      out.push(`${html}</table>`); i--; continue;
    }
    const b = /^([-*•]|\d+[.)])\s+(.*)$/.exec(t);
    if (b) { flush(); const k = /\d/.test(b[1]) ? 'ol' : 'ul'; if (list !== k) { end(); out.push(`<${k}>`); list = k; } out.push(`<li>${inline(b[2])}</li>`); continue; }
    if (t.startsWith('>')) { flush(); end(); out.push(`<blockquote>${inline(t.replace(/^>\s?/, ''))}</blockquote>`); continue; }
    end(); para.push(t);
  }
  flush(); end();
  return out.join('');
}
export function htmlToMd(html) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  const walk = (n) => {
    if (n.nodeType === 3) return n.textContent;
    const kids = [...n.childNodes].map(walk).join(''), tag = n.tagName?.toLowerCase();
    if (/^h[1-6]$/.test(tag)) return `\n${'#'.repeat(Number(tag[1]))} ${kids.trim()}\n\n`;
    if (tag === 'p' || tag === 'div') return `${kids.trim()}\n\n`;
    if (tag === 'strong' || tag === 'b') return `**${kids}**`;
    if (tag === 'em' || tag === 'i') return `*${kids}*`;
    if (tag === 'br') return '\n';
    if (tag === 'li') return `${n.parentElement?.tagName === 'OL' ? `${[...n.parentElement.children].indexOf(n) + 1}.` : '-'} ${kids.trim()}\n`;
    if (tag === 'ul' || tag === 'ol') return `${kids}\n`;
    if (tag === 'a') return `[${kids}](${n.getAttribute('href')})`;
    if (tag === 'tr') return `| ${[...n.children].map((c) => walk(c).trim()).join(' | ')} |\n${n.parentElement?.firstElementChild === n || n.querySelector('th') ? `|${[...n.children].map(() => ' --- ').join('|')}|\n` : ''}`;
    if (tag === 'table') return `${kids}\n`;
    if (tag === 'img') return `![](${n.getAttribute('src')?.startsWith('data:') ? 'picture' : n.getAttribute('src')})`;
    if (tag === 'hr') return '\n---\n';
    return kids;
  };
  return walk(d.body).replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
export const htmlToText = (html) => { const d = new DOMParser().parseFromString(html.replace(/<\/(p|h\d|li|tr|div)>/gi, '$&\n').replace(/<br\s*\/?>/gi, '\n'), 'text/html'); return d.body.textContent.replace(/\n{3,}/g, '\n\n').trim() + '\n'; };

// ---------------- reading the editor's HTML into blocks with styled runs ----------------
const colorHex = (c) => { if (!c) return null; const m = /rgb\w?\((\d+),\s*(\d+),\s*(\d+)/.exec(c); if (m) return [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join(''); const h = /#([0-9a-f]{6}|[0-9a-f]{3})/i.exec(c); return h ? (h[1].length === 3 ? h[1].split('').map((x) => x + x).join('') : h[1]) : null; };
function runsOf(node, st = {}) {
  const out = [];
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { if (n.textContent) out.push({ text: n.textContent.replace(/\s+/g, ' '), ...st }); continue; }
    if (n.nodeType !== 1) continue;
    const t = n.tagName.toLowerCase(), css = n.style || {}, s = { ...st };
    if (t === 'b' || t === 'strong' || /bold|[6-9]00/.test(css.fontWeight || '')) s.bold = true;
    if (t === 'i' || t === 'em' || css.fontStyle === 'italic') s.italic = true;
    if (t === 'u' || /underline/.test(css.textDecoration || '')) s.underline = true;
    if (t === 's' || t === 'strike' || t === 'del' || /line-through/.test(css.textDecoration || '')) s.strike = true;
    if (t === 'code') s.mono = true;
    if (t === 'font' && n.getAttribute('color')) s.color = colorHex(n.getAttribute('color'));
    if (css.color) s.color = colorHex(css.color) || s.color;
    if (css.backgroundColor) s.highlight = colorHex(css.backgroundColor);
    if (t === 'a') s.link = n.getAttribute('href');
    if (t === 'br') { out.push({ text: '\n', ...st }); continue; }
    if (t === 'img') { out.push({ img: n.getAttribute('src'), w: n.naturalWidth || Number(n.getAttribute('width')) || 400, h: n.naturalHeight || Number(n.getAttribute('height')) || 300 }); continue; }
    out.push(...runsOf(n, s));
  }
  return out;
}
export function blocksOf(html) {
  const d = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html'), out = [];
  const align = (n) => (n.style?.textAlign || n.getAttribute?.('align') || '').toLowerCase();
  const visit = (n) => {
    if (n.nodeType === 3) { if (n.textContent.trim()) out.push({ type: 'p', runs: [{ text: n.textContent }] }); return; }
    if (n.nodeType !== 1) return;
    const t = n.tagName.toLowerCase();
    if (/^h[1-6]$/.test(t)) out.push({ type: `h${Math.min(3, Number(t[1]))}`, runs: runsOf(n), align: align(n) });
    else if (t === 'p' || (t === 'div' && ![...n.children].some((c) => /^(p|div|h\d|ul|ol|table)$/i.test(c.tagName)))) out.push({ type: 'p', runs: runsOf(n), align: align(n) });
    else if (t === 'ul' || t === 'ol') [...n.children].forEach((li, i) => out.push({ type: 'li', ordered: t === 'ol', n: i + 1, runs: runsOf(li), level: 0 }));
    else if (t === 'table') out.push({ type: 'table', rows: [...n.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => ({ runs: runsOf(c), head: c.tagName === 'TH' }))) });
    else if (t === 'hr') out.push({ type: n.classList?.contains('page-break') || n.getAttribute?.('data-break') ? 'break' : 'hr' });
    else if (t === 'blockquote') out.push({ type: 'quote', runs: runsOf(n) });
    else if (t === 'img') out.push({ type: 'p', runs: runsOf({ childNodes: [n] }) });
    else [...n.childNodes].forEach(visit);
  };
  [...d.body.firstChild.childNodes].forEach(visit);
  return out;
}

// ---------------- saving as Word ----------------
const dataBytes = (src) => { const m = /^data:image\/(png|jpe?g|gif|bmp);base64,(.+)$/i.exec(src || ''); if (!m) return null; return { type: m[1].toLowerCase().replace('jpeg', 'jpg'), data: Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)) }; };
export async function toDocx(html, { title = 'Document', page = 'A4', margin = 2.54, font = 'Calibri', size = 11, landscape = false, header = '', footer = '', numbers = true } = {}) {
  const D = await import('docx');
  const run = (r) => {
    if (r.img) { const b = dataBytes(r.img); if (!b) return null; const w = Math.min(600, r.w || 400), h = Math.round((r.h || 300) * (w / (r.w || 400))); return new D.ImageRun({ type: b.type === 'jpg' ? 'jpg' : b.type, data: b.data, transformation: { width: w, height: h } }); }
    const tr = new D.TextRun({ text: r.text === '\n' ? '' : r.text, break: r.text === '\n' ? 1 : undefined, bold: r.bold, italics: r.italic, strike: r.strike, underline: r.underline || r.link ? {} : undefined, color: r.link ? '1155CC' : r.color || undefined, font: r.mono ? 'Courier New' : undefined, highlight: r.highlight ? 'yellow' : undefined });
    return r.link ? new D.ExternalHyperlink({ link: r.link, children: [tr] }) : tr;
  };
  const runs = (rs) => rs.map(run).filter(Boolean);
  const al = (a) => ({ center: D.AlignmentType.CENTER, right: D.AlignmentType.RIGHT, justify: D.AlignmentType.JUSTIFIED }[a] || undefined);
  const children = [];
  for (const b of blocksOf(html)) {
    if (b.type === 'table') {
      children.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: b.rows.map((r) => new D.TableRow({ children: r.map((c) => new D.TableCell({ shading: c.head ? { fill: 'EEF1F6' } : undefined, children: [new D.Paragraph({ children: runs(c.runs.map((x) => (c.head ? { ...x, bold: true } : x))) })] })) })) }));
      children.push(new D.Paragraph({ children: [] }));
    } else if (b.type === 'break') children.push(new D.Paragraph({ children: [new D.PageBreak()] }));
    else if (b.type === 'hr') children.push(new D.Paragraph({ border: { bottom: { color: 'C9CED8', size: 6, style: D.BorderStyle.SINGLE, space: 1 } }, children: [] }));
    else children.push(new D.Paragraph({
      children: runs(b.runs), alignment: al(b.align),
      heading: { h1: D.HeadingLevel.HEADING_1, h2: D.HeadingLevel.HEADING_2, h3: D.HeadingLevel.HEADING_3 }[b.type],
      ...(b.type === 'li' ? (b.ordered ? { numbering: { reference: 'tt-num', level: 0 } } : { bullet: { level: 0 } }) : {}),
      ...(b.type === 'quote' ? { indent: { left: 720 }, border: { left: { color: 'C9CED8', size: 12, style: D.BorderStyle.SINGLE, space: 8 } } } : {}),
      spacing: { after: b.type === 'li' ? 60 : 160 },
    }));
  }
  const cm = (x) => Math.round((x / 2.54) * 1440);
  const doc = new D.Document({
    title, creator: 'Jamii', styles: { default: { document: { run: { font, size: size * 2 } } } },
    numbering: { config: [{ reference: 'tt-num', levels: [{ level: 0, format: D.LevelFormat.DECIMAL, text: '%1.', alignment: D.AlignmentType.START, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
    sections: [{ headers: header ? { default: new D.Header({ children: [new D.Paragraph({ children: [new D.TextRun({ text: header, color: '8A92A5', size: 18 })] })] }) } : undefined,
      footers: footer || numbers ? { default: new D.Footer({ children: [new D.Paragraph({ alignment: footer ? D.AlignmentType.LEFT : D.AlignmentType.CENTER, children: [new D.TextRun({ text: footer ? `${footer}    ` : '', color: '8A92A5', size: 18 }), ...(numbers ? [new D.TextRun({ children: [D.PageNumber.CURRENT, ' / ', D.PageNumber.TOTAL_PAGES], color: '8A92A5', size: 18 })] : [])] })] }) } : undefined,
      properties: { page: { size: { ...(page === 'Letter' ? { width: 12240, height: 15840 } : { width: 11906, height: 16838 }), orientation: landscape ? D.PageOrientation.LANDSCAPE : D.PageOrientation.PORTRAIT }, margin: { top: cm(margin), bottom: cm(margin), left: cm(margin), right: cm(margin) } } }, children: children.length ? children : [new D.Paragraph('')] }],
  });
  return D.Packer.toBlob(doc);
}

/** PDF → Word with the exact look: one page picture per page. */
export async function pagesToDocx(pages) {
  const D = await import('docx');
  return D.Packer.toBlob(new D.Document({ sections: pages.map((p) => { const b = dataBytes(p.url), w = 595, h = Math.round(p.h * (w / p.w)); return { properties: { page: { size: { width: Math.round(p.w * 20), height: Math.round(p.h * 20) }, margin: { top: 0, bottom: 0, left: 0, right: 0 } } }, children: [new D.Paragraph({ children: [new D.ImageRun({ type: 'jpg', data: b.data, transformation: { width: w, height: h } })] })] }; }) }));
}

// ---------------- saving as PDF ----------------
export async function toPdf(html, { page = 'A4', margin = 2.54, size = 11, title = '', numbers = true, landscape = false, header = '', footer = '' } = {}) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'pt', format: page === 'Letter' ? 'letter' : 'a4', orientation: landscape ? 'landscape' : 'portrait' }), W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = (margin / 2.54) * 72, maxW = W - 2 * M;
  let y = M;
  const room = (h) => { if (y + h > H - M) { pdf.addPage(); y = M; } };
  const setF = (r, s) => { pdf.setFont(r.mono ? 'courier' : 'helvetica', r.bold && r.italic ? 'bolditalic' : r.bold ? 'bold' : r.italic ? 'italic' : 'normal'); pdf.setFontSize(s); const c = r.link ? '1155cc' : r.color || '15213b'; pdf.setTextColor(`#${c}`); };
  const clean = (t) => t.replace(/[^\u0000-\u00ff“”‘’–—…•€]/g, '');
  /** Lay out styled runs in lines that fit `w`, starting at x. */
  const flow = (rs, s, x, w, lh = 1.4) => {
    const words = []; for (const r of rs) { if (r.img) { words.push({ img: r }); continue; } if (r.text === '\n') { words.push({ br: true }); continue; } for (const part of clean(r.text).split(/(\s+)/)) if (part) words.push({ text: part, r }); }
    let line = [], lw = 0;
    const out = () => { if (!line.length) return; room(s * lh); let cx = x; for (const p of line) { setF(p.r, s); pdf.text(p.text, cx, y + s); if (p.r.underline || p.r.link) pdf.line(cx, y + s + 1.5, cx + pdf.getTextWidth(p.text), y + s + 1.5); if (p.r.strike) pdf.line(cx, y + s * 0.65, cx + pdf.getTextWidth(p.text), y + s * 0.65); cx += pdf.getTextWidth(p.text); } y += s * lh; line = []; lw = 0; };
    for (const wd of words) {
      if (wd.br) { out(); continue; }
      if (wd.img) { out(); const r = wd.img, iw = Math.min(w, (r.w || 400) * 0.75), ih = (r.h || 300) * (iw / (r.w || 400)); room(ih + 6); try { pdf.addImage(r.img, x, y, iw, ih); } catch { /* not a picture the PDF can hold */ } y += ih + 6; continue; }
      setF(wd.r, s); const tw = pdf.getTextWidth(wd.text);
      if (lw + tw > w && line.length) { out(); if (/^\s+$/.test(wd.text)) continue; }
      if (!line.length && /^\s+$/.test(wd.text)) continue;
      line.push(wd); lw += tw;
    }
    out();
  };
  if (title) pdf.setProperties({ title });
  for (const b of blocksOf(html)) {
    if (b.type === 'break') { pdf.addPage(); y = M; continue; }
    if (b.type === 'hr') { room(14); pdf.setDrawColor(200); pdf.line(M, y + 6, W - M, y + 6); y += 14; continue; }
    if (b.type === 'table') {
      const cols = Math.max(...b.rows.map((r) => r.length)), cw = maxW / cols;
      for (const r of b.rows) {
        const heights = r.map((c) => { const t = clean(c.runs.map((x) => x.text || '').join('')); setF({ bold: c.head }, size - 1); return Math.max(1, pdf.splitTextToSize(t || ' ', cw - 8).length) * (size - 1) * 1.3 + 8; });
        const rh = Math.max(...heights); room(rh);
        r.forEach((c, i) => { if (c.head) { pdf.setFillColor(238, 241, 246); pdf.rect(M + i * cw, y, cw, rh, 'F'); } pdf.setDrawColor(201, 206, 216); pdf.rect(M + i * cw, y, cw, rh); setF({ bold: c.head }, size - 1); pdf.text(pdf.splitTextToSize(clean(c.runs.map((x) => x.text || '').join('')) || ' ', cw - 8), M + i * cw + 4, y + size + 2); });
        y += rh;
      }
      y += 10; continue;
    }
    const s = { h1: size * 2, h2: size * 1.55, h3: size * 1.25 }[b.type] || size;
    const runs = b.type.startsWith('h') ? b.runs.map((r) => ({ ...r, bold: true })) : b.runs;
    if (b.type.startsWith('h')) { room(s * 2); y += s * 0.4; }
    if (b.type === 'li') { room(s * 1.4); setF({}, s); pdf.text(b.ordered ? `${b.n}.` : '•', M + 4, y + s); flow(runs, s, M + 20, maxW - 20); y += 2; continue; }
    if (b.type === 'quote') { const y0 = y; flow(runs.map((r) => ({ ...r, italic: true })), s, M + 16, maxW - 16); pdf.setDrawColor(201, 206, 216); pdf.setLineWidth(2); pdf.line(M + 4, y0, M + 4, y); pdf.setLineWidth(1); y += s * 0.6; continue; }
    if (b.align === 'center' || b.align === 'right') {
      const t = clean(runs.map((r) => r.text || '').join('')); setF(runs[0] || {}, s);
      for (const ln of pdf.splitTextToSize(t, maxW)) { room(s * 1.4); pdf.text(ln, b.align === 'center' ? W / 2 : W - M, y + s, { align: b.align }); y += s * 1.4; }
    } else flow(runs, s, M, maxW);
    y += b.type.startsWith('h') ? s * 0.3 : s * 0.6;
  }
  { const n = pdf.getNumberOfPages(); for (let i = 1; i <= n; i++) { pdf.setPage(i); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor('#8a92a5');
    if (header) pdf.text(clean(header), M, M / 2);
    if (footer) pdf.text(clean(footer), M, H - M / 2);
    if (numbers) pdf.text(`${i} / ${n}`, footer ? W - M : W / 2, H - M / 2, { align: footer ? 'right' : 'center' }); } }
  return pdf.output('blob');
}