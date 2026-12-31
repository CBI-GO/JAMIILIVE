/** Reads a contacts file (.vcf) from any phone: names, numbers, email. */
const soft = (t) => t.replace(/=\r?\n/g, '').replace(/\r?\n[ \t]/g, '');
const quoted = (v) => { try { return decodeURIComponent(v.replace(/%/g, '%25').replace(/=([0-9A-F]{2})/gi, '%$1')); } catch { return v; } };
const plain = (v) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
export function readContacts(text) {
  const out = [];
  for (const card of soft(String(text)).split(/BEGIN:VCARD/i).slice(1)) {
    const c = { name: '', numbers: [], email: '' }; let n = '';
    for (const line of card.split(/\r?\n/)) {
      const at = line.indexOf(':'); if (at < 1) continue;
      const [key, ...opts] = line.slice(0, at).split(';'), raw = line.slice(at + 1), v = plain(opts.some((o) => /QUOTED-PRINTABLE/i.test(o)) ? quoted(raw) : raw), k = key.replace(/^item\d+\./i, '').toUpperCase();
      if (!v) continue;
      if (k === 'FN') c.name = v; else if (k === 'N') n = v.split(';').slice(0, 2).reverse().join(' ').trim(); else if (k === 'TEL') c.numbers.push(v.replace(/^tel:/i, '')); else if (k === 'EMAIL' && !c.email) c.email = v;
    }
    c.name = (c.name || n).slice(0, 80); c.numbers = [...new Set(c.numbers)].slice(0, 6); if (c.numbers.length) out.push(c);
  }
  return out;
}
