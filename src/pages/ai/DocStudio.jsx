/**
 * Documents (like a small Word, on the phone) and PDF tools.
 *   open      Word (.docx), PDF (as editable text), text, Markdown, HTML, CSV · a photo of a page (Quick AI reads it)
 *   start     blank, or a template: letter, CV, invoice, quotation, meeting minutes, notice, receipt
 *   edit      headings, bold/italic/underline/strike, colour and highlight, alignment, lists, indent, links, tables,
 *             pictures, lines, find & replace, word count, undo/redo
 *   AI        on the whole document or just the words you select: summarise, rewrite, formal, simple, fix spelling,
 *             translate English ⇄ Kiswahili, bullet points, table, letter, or anything you type; "Help" explains how
 *   save as   Word (.docx), PDF (A4/Letter, margins, page numbers), text, Markdown, HTML · keep · send · save the project
 *   PDF tools merge, organise, split, sign, photos → PDF, PDF → pictures, PDF → Word
 */
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { ShareBar } from './Studio.jsx';
import { askHelp, dropProject, listProjects, loadProject, saveProject, shrink } from './lib.jsx';
import { htmlToMd, htmlToText, mdToHtml, openFile, toDocx, toPdf } from './docconvert.js';
import PdfTools from './PdfTools.jsx';

const today = () => new Date().toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' });
const TEMPLATES = {
  letter: ['Letter', () => `<p>Your name<br>P.O. Box 00000, Nairobi<br>0712 345 678</p><p>${today()}</p><p>The Manager<br>Company name<br>Nairobi</p><p>Dear Sir/Madam,</p><h3>RE: Subject of the letter</h3><p>Write the purpose of your letter here.</p><p>Add the details here.</p><p>Yours faithfully,</p><p><br>Your name</p>`],
  cv: ['CV', () => `<h1>Your Name</h1><p>Nairobi · 0712 345 678 · you@mail.com</p><h2>Profile</h2><p>Two or three lines about you and the work you want.</p><h2>Experience</h2><h3>Job title — Company (2023–now)</h3><ul><li>What you did and achieved</li><li>Another result, with numbers if you can</li></ul><h2>Education</h2><p><strong>Course</strong> — School, year</p><h2>Skills</h2><ul><li>Skill one</li><li>Skill two</li></ul><h2>Referees</h2><p>Name, title, phone</p>`],
  invoice: ['Invoice', () => `<h1>INVOICE</h1><p><strong>From:</strong> Your business · 0712 345 678<br><strong>To:</strong> Customer name<br><strong>Invoice no.:</strong> 001 · <strong>Date:</strong> ${today()}</p><table><tr><th>Item</th><th>Qty</th><th>Price (KES)</th><th>Total (KES)</th></tr><tr><td>Item one</td><td>1</td><td>1,000</td><td>1,000</td></tr><tr><td>Item two</td><td>2</td><td>500</td><td>1,000</td></tr><tr><td></td><td></td><td><strong>Total</strong></td><td><strong>2,000</strong></td></tr></table><p>Pay with Jamii: scan our QR code or use our pay code.</p><p>Thank you for your business.</p>`],
  quote: ['Quotation', () => `<h1>QUOTATION</h1><p><strong>For:</strong> Customer name · <strong>Date:</strong> ${today()} · <strong>Valid for:</strong> 14 days</p><table><tr><th>Description</th><th>Qty</th><th>Unit price (KES)</th><th>Amount (KES)</th></tr><tr><td>Service or product</td><td>1</td><td>0</td><td>0</td></tr></table><p><strong>Terms:</strong> 50% deposit, balance on delivery.</p>`],
  minutes: ['Meeting minutes', () => `<h1>Minutes of the meeting</h1><p><strong>Date:</strong> ${today()} · <strong>Venue:</strong> · <strong>Chair:</strong></p><h2>Present</h2><ul><li>Name</li></ul><h2>Agenda</h2><ol><li>Opening prayer and introductions</li><li>Matters arising</li><li>AOB</li></ol><h2>Discussion and decisions</h2><p>Write what was agreed.</p><h2>Action points</h2><table><tr><th>Action</th><th>Who</th><th>By when</th></tr><tr><td></td><td></td><td></td></tr></table><p>Meeting closed at …</p>`],
  notice: ['Notice', () => `<h1 style="text-align:center">NOTICE</h1><p style="text-align:center"><strong>To all members</strong></p><p>Write the notice here: what, when and where.</p><p>Signed,<br>Secretary · ${today()}</p>`],
  receipt: ['Receipt', () => `<h2 style="text-align:center">RECEIPT</h2><p><strong>No.:</strong> 001 · <strong>Date:</strong> ${today()}</p><p>Received from ………………… the sum of KES ………… being payment for ……………………</p><p><strong>Paid by:</strong> Jamii / M-Pesa / Cash</p><p>Signature: ……………</p>`],
};
const AI_ACTIONS = [['fix', 'Fix spelling'], ['rewrite', 'Rewrite'], ['formal', 'Make formal'], ['simple', 'Make simple'], ['summarise', 'Summarise'], ['bullets', 'Bullet points'], ['table', 'Make a table'], ['letter', 'Turn into a letter'], ['translate_sw', 'To Kiswahili'], ['translate_en', 'To English']];
const BUTTONS = 'Open (Word, PDF, text, photo of a page), Templates, toolbar (paragraph style, bold, italic, underline, strike, colour, highlight, align, lists, indent, link, table, picture, line, clear formatting, undo/redo), Find & replace, AI actions on all or the selected words, Ask AI, Save as Word/PDF/text/Markdown/HTML (A4/Letter, margins), Keep, Send, Save project, PDF tools (merge, organise, split, sign, photos to PDF, PDF to pictures, PDF to Word)';

export default function DocStudio() {
  const [mode, setMode] = useState('edit'), [doc, setDoc] = useState(null);
  return <div className="ie-col">
    <div className="ie-row"><button type="button" className={`ie-chip big ${mode === 'edit' ? 'on' : ''}`} onClick={() => setMode('edit')}><Icon name="doc" size={16} /> Documents</button><button type="button" className={`ie-chip big ${mode === 'pdf' ? 'on' : ''}`} onClick={() => setMode('pdf')}><Icon name="layers" size={16} /> PDF tools</button></div>
    {mode === 'pdf' ? <PdfTools onOpenInEditor={(d) => { setDoc(d); setMode('edit'); }} /> : doc ? <Editor start={doc} onClose={() => setDoc(null)} /> : <DStart onOpen={setDoc} />}
  </div>;
}

function DStart({ onOpen }) {
  const [busy, setBusy] = useState(''), [err, setErr] = useState(''), [projects, setProjects] = useState([]);
  useEffect(() => { listProjects('doc').then(setProjects).catch(() => {}); }, []);
  const open = async (f) => { setBusy('Opening…'); setErr(''); try { onOpen(await openFile(f)); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  const readPhoto = async (f) => {
    setBusy('Quick AI is reading the page…'); setErr('');
    try { const img = await shrink(f, 1800, 0.9); const r = await api('/ai/vision', { method: 'POST', body: { images: [img], question: 'Type out all the text in this picture exactly, keeping headings, lists and tables. Reply in Markdown only, nothing else.' } }); onOpen({ name: f.name.replace(/\.[^.]+$/, ''), html: mdToHtml(r.text) }); }
    catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  return <div className="st-start">
    <label className="btn btn-primary btn-lg"><Icon name="doc" size={18} /> Open a document<input type="file" accept=".docx,.pdf,.txt,.md,.html,.htm,.csv,.doc,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) open(f); }} /></label>
    <label className="btn btn-ghost btn-lg"><Icon name="camera" size={18} /> Photo of a page → text (AI)<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) readPhoto(f); }} /></label>
    <button type="button" className="btn btn-ghost btn-lg" onClick={() => onOpen({ name: 'Untitled document', html: '<p></p>' })}><Icon name="plus" size={18} /> Blank document</button>
    {busy && <p className="st-say"><span className="spinner" /> {busy}</p>}
    {err && <p className="bad-text small">{err}</p>}
    <section className="ie-col"><b>Templates</b><div className="ie-row">{Object.entries(TEMPLATES).map(([k, [n, f]]) => <button key={k} type="button" className="ie-chip big" onClick={() => onOpen({ name: n, html: f() })}><Icon name="doc" size={16} /> {n}</button>)}</div></section>
    {projects.length > 0 && <section className="ie-col"><b>Carry on with a saved document</b>{projects.map((x) => <div key={x.id} className="ie-layer"><button type="button" className="grow" onClick={async () => { const p = await loadProject(x.id); if (p) onOpen({ ...p.data, projId: p.id }); }}><Icon name="doc" size={16} /> {x.name} <small className="muted">{new Date(x.at).toLocaleDateString('en-KE')}</small></button><button type="button" className="ie-ic" onClick={async () => { await dropProject(x.id); setProjects(await listProjects('doc')); }} aria-label="Delete"><Icon name="trash" size={14} /></button></div>)}</section>}
    <p className="small muted">Everything stays on this phone until you send or post it.</p>
  </div>;
}

function Editor({ start, onClose }) {
  const ed = useRef(null), savedSel = useRef(null);
  const [name, setName] = useState(start.name || 'Document'), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [say, setSay] = useState(''), [out, setOut] = useState(null), [words, setWords] = useState(0), [panel, setPanel] = useState(''), [q, setQ] = useState(''), [find, setFind] = useState(['', '']), [page, setPage] = useState({ page: 'A4', margin: 2.54, size: 11, numbers: true, landscape: false, header: '', footer: '' }), [versions, setVersions] = useState([]), [notes, setNotes] = useState([]), [projId, setProjId] = useState(start.projId || null);
  useEffect(() => { if (ed.current) { ed.current.innerHTML = start.html || '<p></p>'; count(); } }, [start]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = () => setWords((ed.current?.innerText.trim().match(/\S+/g) || []).length);
  const cmd = (c, v = null) => { ed.current?.focus(); restore(); document.execCommand(c, false, v); count(); setOut(null); };
  const keep = () => { const s = getSelection(); if (s.rangeCount && ed.current?.contains(s.anchorNode)) savedSel.current = s.getRangeAt(0).cloneRange(); };
  const restore = () => { if (savedSel.current) { const s = getSelection(); s.removeAllRanges(); s.addRange(savedSel.current); } };
  const selected = () => { const s = getSelection(); return s.rangeCount && !s.isCollapsed && ed.current?.contains(s.anchorNode) ? s : null; };
  const html = () => (ed.current?.innerHTML || '').replace(/<mark class="de-comment"[^>]*>(.*?)<\/mark>/g, '$1');
  // ---- page breaks, contents, comments and versions (kept on this phone) ----
  const VKEY = `tt_doc_versions:${start.projId || name}`;
  const loadVersions = () => { try { setVersions(JSON.parse(localStorage.getItem(VKEY) || '[]')); } catch { setVersions([]); } };
  const saveVersion = (why = 'Saved by you') => { const list = (() => { try { return JSON.parse(localStorage.getItem(VKEY) || '[]'); } catch { return []; } })(); list.unshift({ at: Date.now(), why, html: ed.current?.innerHTML || '' }); try { localStorage.setItem(VKEY, JSON.stringify(list.slice(0, 20))); } catch { /* full */ } setVersions(list.slice(0, 20)); setSay('Version saved'); };
  const pageBreak = () => cmd('insertHTML', '<hr class="page-break" data-break="1"><p><br></p>');
  const contents = () => {
    const hs = [...ed.current.querySelectorAll('h1,h2,h3')].filter((h) => !h.closest('.de-toc')); if (!hs.length) { setSay('Add headings first (Style → Heading), then make the contents'); return; }
    hs.forEach((h, i) => { if (!h.id) h.id = `h-${i}-${Date.now().toString(36)}`; });
    ed.current.querySelector('.de-toc')?.remove();
    cmd('insertHTML', `<div class="de-toc"><h3>Contents</h3><ul>${hs.map((h) => `<li style="margin-left:${(Number(h.tagName[1]) - 1) * 14}px"><a href="#${h.id}">${h.textContent}</a></li>`).join('')}</ul></div><p><br></p>`);
  };
  const listNotes = () => setNotes([...(ed.current?.querySelectorAll('mark.de-comment') || [])].map((m, i) => ({ i, text: m.textContent, note: m.dataset.note, by: m.dataset.by })));
  const comment = () => { restore(); const sel = window.getSelection(); if (!sel || sel.isCollapsed) { setSay('Select some words first, then tap Comment'); return; } const note = prompt('Your comment'); if (!note) return;
    const m = document.createElement('mark'); m.className = 'de-comment'; m.dataset.note = note; m.dataset.by = 'You'; m.title = note; try { sel.getRangeAt(0).surroundContents(m); } catch { m.appendChild(sel.getRangeAt(0).extractContents()); sel.getRangeAt(0).insertNode(m); } setPanel('notes'); listNotes(); };
  const resolve = (i) => { const m = ed.current.querySelectorAll('mark.de-comment')[i]; if (m) m.replaceWith(...m.childNodes); listNotes(); };

  const table = () => { const r = Number(prompt('How many rows?', '3')), c = Number(prompt('How many columns?', '3')); if (!r || !c) return; cmd('insertHTML', `<table>${Array.from({ length: r }, (_, i) => `<tr>${Array.from({ length: c }, () => (i ? '<td>&nbsp;</td>' : '<th>Heading</th>')).join('')}</tr>`).join('')}</table><p></p>`); };
  const picture = async (f) => { const src = await shrink(f, 1400, 0.85); cmd('insertHTML', `<img src="${src}" alt="" style="max-width:100%"><p></p>`); };
  const link = () => { const u = prompt('Link address (https://…)'); if (u && /^https?:\/\//.test(u)) cmd('createLink', u); };
  const replaceAll = () => { const [a, b] = find; if (!a) return; const walk = document.createTreeWalker(ed.current, NodeFilter.SHOW_TEXT); let n, k = 0; while ((n = walk.nextNode())) { const parts = n.textContent.split(a); if (parts.length > 1) { k += parts.length - 1; n.textContent = parts.join(b); } } setSay(`${k} replaced.`); count(); };

  // ---- AI: on the selected words, or the whole document ----
  const ai = async (action, instruction) => {
    const s = selected(), text = s ? s.toString() : htmlToText(html());
    if (!text.trim()) return setErr('Write or open something first.');
    setBusy(`Quick AI is working${s ? ' on the selected words' : ''}…`); setErr(''); setSay('');
    try {
      const r = await api('/ai/doc', { method: 'POST', body: { text: text.slice(0, 190_000), action, ...(instruction ? { instruction } : {}) } });
      const piece = mdToHtml(r.text);
      if (s) {
        const range = s.getRangeAt(0), tmp = document.createElement('div'); tmp.innerHTML = piece;
        // the block (paragraph, heading, list item) the selection sits in, if the selection is all of it
        let blk = range.commonAncestorContainer; while (blk && blk !== ed.current && !(blk.nodeType === 1 && /^(P|H[1-6]|LI|BLOCKQUOTE|DIV)$/.test(blk.tagName))) blk = blk.parentNode;
        const whole = blk && blk !== ed.current && range.toString().trim() === blk.textContent.trim();
        if (whole && blk.tagName !== 'LI') { blk.replaceWith(...tmp.childNodes); }
        else {
          // inside a line: keep it as words (paragraphs become line breaks)
          const words = [...tmp.children].length ? [...tmp.children].map((c) => c.innerHTML.replace(/<\/?(ul|ol|h\d|p|blockquote)[^>]*>/g, '').replace(/<li>/g, '• ').replace(/<\/li>/g, ' ')).join('<br>') : tmp.innerHTML;
          range.deleteContents(); const span = document.createElement('span'); span.innerHTML = words; range.insertNode(span); span.replaceWith(...span.childNodes);
        }
      }
      else ed.current.innerHTML = piece;
      count(); setOut(null); setSay('Done. Undo (↶) takes it back.');
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const askEdit = async (instruction) => {
    setBusy('Quick AI is editing…'); setErr('');
    try { const r = await api('/ai/plan', { method: 'POST', body: { kind: 'doc', instruction, state: { html: html().replace(/src="data:[^"]+"/g, 'src="picture"') } } }); if (r.html) { const pics = [...html().matchAll(/src="(data:[^"]+)"/g)].map((m) => m[1]); let i = 0; ed.current.innerHTML = r.html.replace(/src="picture"/g, () => `src="${pics[i++] || ''}"`); count(); } setSay(r.say || 'Done.'); setOut(null); }
    catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const help = async (question) => { setBusy('Asking for help…'); setErr(''); try { setSay(await askHelp('document editor', question, BUTTONS)); } catch (e) { setErr(e.message); } finally { setBusy(''); } };

  // ---- saving ----
  const safe = (name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'Document');
  const saveAs = async (kind) => {
    setBusy('Making the file…'); setErr(''); saveVersion(`Saved as ${kind.toUpperCase()}`);
    try {
      const h = html();
      const blob = kind === 'docx' ? await toDocx(h, { title: name, page: page.page, margin: page.margin, size: page.size, landscape: page.landscape, header: page.header, footer: page.footer, numbers: page.numbers })
        : kind === 'pdf' ? await toPdf(h, { title: name, page: page.page, margin: page.margin, size: page.size, numbers: page.numbers, landscape: page.landscape, header: page.header, footer: page.footer })
          : kind === 'md' ? new Blob([htmlToMd(h)], { type: 'text/markdown' })
            : kind === 'html' ? new Blob([`<!doctype html><meta charset="utf-8"><title>${name}</title><body style="font-family:sans-serif;max-width:800px;margin:auto;padding:24px">${h}</body>`], { type: 'text/html' })
              : new Blob([htmlToText(h)], { type: 'text/plain' });
      setOut({ blob, name: `${safe}.${kind}` });
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const saveProj = async () => { const id = await saveProject({ id: projId, kind: 'doc', name, data: { name, html: html() } }); setProjId(id); setSay('Saved on this device. Open it again from the start screen.'); };

  const B = ({ c, v, title, children }) => <button type="button" title={title} aria-label={title} onMouseDown={(e) => e.preventDefault()} onClick={() => cmd(c, v)}>{children}</button>;
  return <div className="de">
    <div className="st-top">
      <button type="button" className="btn btn-ghost btn-small" onClick={() => { if (confirm('Close this document? Save it first if you want to keep it.')) onClose(); }}><Icon name="back" size={16} /> Close</button>
      <input className="st-title" value={name} onChange={(e) => setName(e.target.value)} aria-label="Document name" />
      <button type="button" className="btn btn-ghost btn-small" onClick={saveProj}><Icon name="archive" size={16} /> Save</button>
    </div>
    <div className="de-bar" onMouseDown={keep}>
      <B c="undo" title="Undo">↶</B><B c="redo" title="Redo">↷</B>
      <select onChange={(e) => { cmd('formatBlock', e.target.value); e.target.value = ''; }} defaultValue="" aria-label="Style"><option value="" disabled>Style</option><option value="P">Normal</option><option value="H1">Title</option><option value="H2">Heading</option><option value="H3">Subheading</option><option value="BLOCKQUOTE">Quote</option></select>
      <B c="bold" title="Bold"><b>B</b></B><B c="italic" title="Italic"><i>I</i></B><B c="underline" title="Underline"><u>U</u></B><B c="strikeThrough" title="Strike"><s>S</s></B>
      <label className="de-col" title="Text colour">A<input type="color" onChange={(e) => cmd('foreColor', e.target.value)} /></label>
      <label className="de-col hl" title="Highlight">▮<input type="color" defaultValue="#fff59d" onChange={(e) => cmd('hiliteColor', e.target.value)} /></label>
      <B c="justifyLeft" title="Left">⯇</B><B c="justifyCenter" title="Centre">≡</B><B c="justifyRight" title="Right">⯈</B><B c="justifyFull" title="Justify">☰</B>
      <B c="insertUnorderedList" title="Bullets">•</B><B c="insertOrderedList" title="Numbers">1.</B><B c="outdent" title="Less indent">⇤</B><B c="indent" title="More indent">⇥</B>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={link} title="Link">🔗</button>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={table} title="Table">▦</button>
      <label title="Picture">🖼<input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) picture(f); }} /></label>
      <B c="insertHorizontalRule" title="Line">―</B><B c="removeFormat" title="Clear formatting">⌫</B>
      <button type="button" onClick={() => setPanel(panel === 'find' ? '' : 'find')} title="Find & replace">🔎</button>
      <button type="button" onClick={pageBreak} title="Page break">⤓ Page</button>
      <button type="button" onClick={contents} title="Table of contents from your headings">☰ Contents</button>
      <button type="button" onClick={comment} title="Comment on the selected words">💬</button>
      <button type="button" onClick={() => { const p2 = panel === 'notes' ? '' : 'notes'; setPanel(p2); listNotes(); }} title="All comments">Comments</button>
      <button type="button" onClick={() => { const p2 = panel === 'versions' ? '' : 'versions'; setPanel(p2); loadVersions(); }} title="Version history">🕘</button>
    </div>
    {panel === 'find' && <div className="ie-row de-find"><input value={find[0]} onChange={(e) => setFind([e.target.value, find[1]])} placeholder="Find" /><input value={find[1]} onChange={(e) => setFind([find[0], e.target.value])} placeholder="Replace with" /><button type="button" className="ie-chip" onClick={replaceAll}>Replace all</button></div>}
    {panel === 'notes' && <div className="ie-col de-notes">{notes.length ? notes.map((n) => <div key={n.i} className="ie-layer"><span className="grow small"><b>{n.by}:</b> {n.note}<br /><span className="muted">on “{n.text.slice(0, 60)}”</span></span><button type="button" className="ie-chip" onClick={() => resolve(n.i)}>Resolve</button></div>) : <span className="small muted">No comments. Select words and tap 💬.</span>}<span className="small muted">Comments are left out when you save as Word or PDF.</span></div>}
    {panel === 'versions' && <div className="ie-col de-notes"><button type="button" className="ie-chip" onClick={() => saveVersion()}>Save this version now</button>{versions.map((v) => <div key={v.at} className="ie-layer"><span className="grow small">{new Date(v.at).toLocaleString('en-KE')} · {v.why}</span><button type="button" className="ie-chip" onClick={() => { saveVersion('Before going back'); ed.current.innerHTML = v.html; count(); setSay('Went back to that version'); }}>Go back to this</button></div>)}{!versions.length && <span className="small muted">No versions yet. A version is kept each time you save a file.</span>}</div>}
    <div className={`de-page ${page.page} ${page.landscape ? 'landscape' : ''}`}>
      {page.header && <div className="de-hf">{page.header}</div>}<div ref={ed} className="de-ed" contentEditable suppressContentEditableWarning spellCheck onInput={() => { count(); setOut(null); }} onKeyUp={keep} onMouseUp={keep} />{page.footer && <div className="de-hf">{page.footer}</div>}</div>
    <p className="small muted">{words} words · select words to use AI on just them</p>
    {busy && <p className="st-say"><span className="spinner" /> {busy}</p>}
    {say && !busy && <div className="st-say ie-say"><Icon name="sparkle" size={16} /><span className="grow" style={{ whiteSpace: 'pre-wrap' }}>{say}</span><button type="button" className="ie-ic" onClick={() => setSay('')} aria-label="Close"><Icon name="close" size={14} /></button></div>}
    {err && <p className="bad-text small">{err}</p>}
    <section className="card ie-col">
      <b><Icon name="sparkle" size={16} /> Quick AI</b>
      <div className="ie-row">{AI_ACTIONS.map(([k, n]) => <button key={k} type="button" className="ie-chip" onMouseDown={keep} onClick={() => { restore(); ai(k); }}>{n}</button>)}</div>
      <div className="st-ask"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. add a closing paragraph asking for payment by Friday" onKeyDown={(e) => e.key === 'Enter' && q.trim() && askEdit(q.trim())} /><button type="button" className="btn btn-primary btn-small" disabled={!q.trim()} onClick={() => askEdit(q.trim())}>Do it</button></div>
      <div className="ie-row"><button type="button" className="ie-chip" disabled={!q.trim()} onMouseDown={keep} onClick={() => { restore(); ai('custom', q.trim()); }}>Do it to the selected words</button><button type="button" className="ie-chip" disabled={!q.trim()} onClick={() => help(q.trim())}><Icon name="help" size={14} /> How do I do this?</button></div>
    </section>
    <section className="card ie-col">
      <b>Save as</b>
      <div className="ie-row"><select value={page.page} onChange={(e) => setPage({ ...page, page: e.target.value })} aria-label="Page size"><option>A4</option><option>Letter</option></select><select value={page.margin} onChange={(e) => setPage({ ...page, margin: Number(e.target.value) })} aria-label="Margins"><option value={2.54}>Normal margins</option><option value={1.27}>Narrow</option><option value={3.18}>Wide</option></select><select value={page.size} onChange={(e) => setPage({ ...page, size: Number(e.target.value) })} aria-label="Text size">{[10, 11, 12, 14].map((s) => <option key={s} value={s}>{s} pt</option>)}</select><label className="ie-line"><input type="checkbox" checked={page.numbers} onChange={(e) => setPage({ ...page, numbers: e.target.checked })} /> Page numbers</label>
        <label className="ie-line"><input type="checkbox" checked={page.landscape} onChange={(e) => setPage({ ...page, landscape: e.target.checked })} /> Landscape</label>
        <input value={page.header} onChange={(e) => setPage({ ...page, header: e.target.value })} placeholder="Header on every page" aria-label="Header" />
        <input value={page.footer} onChange={(e) => setPage({ ...page, footer: e.target.value })} placeholder="Footer on every page" aria-label="Footer" /></div>
      <div className="ie-row"><button type="button" className="btn btn-primary btn-small" onClick={() => saveAs('docx')}>Word (.docx)</button><button type="button" className="btn btn-primary btn-small" onClick={() => saveAs('pdf')}>PDF</button><button type="button" className="ie-chip" onClick={() => saveAs('txt')}>Text</button><button type="button" className="ie-chip" onClick={() => saveAs('md')}>Markdown</button><button type="button" className="ie-chip" onClick={() => saveAs('html')}>Web page</button></div>
    </section>
    {out && <ShareBar blob={out.blob} name={out.name} kind="doc" prompt={name} />}
  </div>;
}