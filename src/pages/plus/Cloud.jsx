// 74. NEW FILE: src/pages/plus/Cloud.jsx
/**
 * Batch 15 — Jamii Cloud (/cloud): my files and folders, shared with me, trash; upload with progress; a file's versions
 * (restore one), sharing with a person or by link and turning it off; preview and download. /cloud/s/:token: a shared link.
 */
import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { State, Tabs, blobUrl, confirmDo, download, size, useSave, when } from './kit.jsx';

const iconOf = (mime) => (mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'headphones' : 'doc');
const MAX = 19 * 1024 * 1024;

/** Upload one file to storage with progress; returns the storage id. */
function putFile(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', url); x.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    x.onload = () => { try { if (x.status >= 300) throw new Error(); resolve(JSON.parse(x.responseText).storageId); } catch { reject(new Error('The upload failed. Try again.')); } };
    x.onerror = () => reject(new Error(navigator.onLine === false ? 'You are offline. Try again when you are connected.' : 'The upload failed. Try again.'));
    x.send(file);
  });
}

export function Cloud() {
  const [params, setParams] = useSearchParams(), tab = params.get('tab') || 'mine', folder = params.get('folder') || '', [q, setQ] = useState('');
  const go = (o) => { const p = new URLSearchParams(params); Object.entries(o).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k))); setParams(p, { replace: true }); };
  const mine = useAsync(() => (tab === 'shared' ? Promise.resolve(null) : api(`/cloud?${new URLSearchParams({ ...(folder && tab === 'mine' ? { folder } : {}), ...(tab === 'trash' ? { trash: '1' } : {}), ...(q.trim() ? { q: q.trim() } : {}) })}`)), [tab, folder, q]);
  const shared = useAsync(() => (tab === 'shared' ? api('/cloud/shared') : Promise.resolve(null)), [tab]);
  const [up, setUp] = useState(null), [open, setOpen] = useState(params.get('file') || null), s = useSave(), input = useRef(null);
  const d = tab === 'shared' ? shared : mine;
  const upload = async (files, fileId) => {
    for (const file of files) {
      if (file.size > MAX) { s.setErr(`${file.name} is bigger than 19 MB`); continue; }
      setUp({ name: file.name, pct: 0 });
      const ok = await s.run('up', async () => {
        const { url } = await api('/cloud/upload-url', { method: 'POST', body: {} });
        const storageId = await putFile(url, file, (pct) => setUp({ name: file.name, pct }));
        await api('/cloud/files', { method: 'POST', body: fileId ? { storageId, fileId } : { storageId, name: file.name.slice(0, 120), folderId: folder || undefined } });
        return true;
      });
      if (!ok) break;
    }
    setUp(null); mine.reload();
  };
  const newFolder = () => { const name = window.prompt('Folder name'); if (name?.trim()) s.run('f', async () => { await api('/cloud/folders', { method: 'POST', body: { name: name.trim(), parentId: folder || undefined } }); mine.reload(); }); };
  const delFolder = () => confirmDo('Delete this folder? It must be empty.') && s.run('f', async () => { await api(`/cloud/folders/${folder}`, { method: 'DELETE' }); go({ folder: '' }); });
  const data = mine.data, used = data?.used || 0, quota = data?.quota || 1;
  return (
    <Page title="Jamii Cloud" subtitle={data ? `${size(used)} of ${size(quota)} used` : 'Your files, on every device'} back="/">
      <Tabs tabs={[['mine', 'My files'], ['shared', 'Shared with me'], ['trash', 'Trash']]} value={tab} onChange={(k) => go({ tab: k, folder: '' })} />
      {tab === 'mine' && <div className="row wrap">
        <input ref={input} type="file" multiple hidden onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} />
        <button type="button" className="btn btn-primary btn-small" onClick={() => input.current?.click()} disabled={!!up}><Icon name="upload" size={14} /> Upload</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={newFolder}>New folder</button>
        {folder && <button type="button" className="btn btn-ghost btn-small" onClick={delFolder}>Delete folder</button>}
        <input className="input grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search my files" aria-label="Search my files" style={{ minWidth: 140 }} />
      </div>}
      {data && tab !== 'shared' && <div aria-label={`${Math.round((used / quota) * 100)}% of your Cloud used`} style={{ height: 6, borderRadius: 4, background: 'var(--line, #e5e7eb)' }}><div style={{ height: 6, borderRadius: 4, width: `${Math.min(100, (used / quota) * 100)}%`, background: used / quota > 0.9 ? '#DC2626' : 'var(--app-color, #15803D)' }} /></div>}
      {up && <div className="alert alert-info" role="status">Uploading {up.name}… {up.pct}%</div>}
      <Alert>{s.err}</Alert>
      {tab === 'mine' && folder && data?.folder && <div className="row small"><button type="button" className="link" onClick={() => go({ folder: data.all_folders.find((f) => f.id === folder)?.parent_id || '' })}>← Back</button><b>📁 {data.folder.name}</b></div>}
      <State loading={d.loading} error={d.error} empty={d.data && !(d.data.files?.length || d.data.folders?.length)} emptyText={tab === 'trash' ? 'The trash is empty.' : tab === 'shared' ? 'Nothing is shared with you yet.' : 'Upload files (up to 19 MB each). Old versions are kept, and you choose who can see each file.'} onRetry={d.reload}>
        <section className="card" style={{ padding: 6 }}>
          {d.data?.folders?.map((f) => <button key={f.id} type="button" className="list-row" onClick={() => go({ folder: f.id })} style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', cursor: 'pointer', color: 'inherit', gap: 10, alignItems: 'center' }}><span aria-hidden>📁</span><b className="grow">{f.name}</b><Icon name="chevron" size={16} /></button>)}
          {d.data?.files?.map((f) => <button key={f.id} type="button" className="list-row" onClick={() => setOpen(f.id)} style={{ width: '100%', background: 'none', border: 0, textAlign: 'left', cursor: 'pointer', color: 'inherit', gap: 10, alignItems: 'center' }}>
            <Icon name={iconOf(f.mime)} size={20} /><span className="grow"><b>{f.name}</b><span className="small muted" style={{ display: 'block' }}>{size(f.size)} · {when(f.updated_at)}{f.versions > 1 ? ` · ${f.versions} versions` : ''}{f.owner ? ` · from ${f.owner}` : ''}{f.access === 'edit' ? ' · you can edit' : ''}</span></span>
          </button>)}
        </section>
      </State>
      {open && <FileSheet id={open} folders={data?.all_folders || []} onClose={() => { setOpen(null); go({ file: '' }); }} onChanged={() => { mine.reload(); shared.reload(); }} onNewVersion={(fid, files) => upload(files, fid)} />}
    </Page>
  );
}

function FileSheet({ id, folders, onClose, onChanged, onNewVersion }) {
  const d = useAsync(() => api(`/cloud/files/${id}`), [id]), [preview, setPreview] = useState(null), [phone, setPhone] = useState(''), [edit, setEdit] = useState(false), [link, setLink] = useState(''), s = useSave(), input = useRef(null);
  const f = d.data?.file, owner = f?.access === 'owner';
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  const show = (v) => s.run('pv', async () => setPreview({ url: await blobUrl(`/cloud/files/${id}/download${v !== undefined ? `?v=${v}` : ''}`), mime: f.mime }));
  const act = (k, fn, ok) => s.run(k, async () => { await fn(); await d.reload(); onChanged(); }, ok);
  const share = (e) => { e.preventDefault(); act('sh', () => api(`/cloud/files/${id}/shares`, { method: 'POST', body: { phone, canEdit: edit } }), 'Shared'); setPhone(''); };
  const makeLink = () => s.run('ln', async () => { const r = await api(`/cloud/files/${id}/shares`, { method: 'POST', body: { link: true, days: 30 } }); setLink(r.url); d.reload(); });
  const rename = () => { const n = window.prompt('New name', f.name); if (n?.trim() && n.trim() !== f.name) act('rn', () => api(`/cloud/files/${id}`, { method: 'PATCH', body: { name: n.trim() } })); };
  // never HTML or scripts: a shared file must not run code inside Jamii
  const canPreview = f && (f.mime.startsWith('image/') || ['application/pdf', 'text/plain', 'text/csv'].includes(f.mime) || f.mime.startsWith('video/') || f.mime.startsWith('audio/'));
  return <Sheet title={f?.name || 'File'} onClose={onClose}>
    <div className="stack" style={{ maxHeight: '78vh', overflowY: 'auto' }}>
      <State loading={d.loading && !f} error={d.error}>{f && <>
        <span className="small muted">{size(f.size)} · {f.mime} · {when(f.updated_at)}{f.owner ? ` · owner ${f.owner}` : ''}</span>
        <div className="row wrap">
          <Btn className="btn-small" loading={s.busy === 'dl'} onClick={() => s.run('dl', () => download(`/cloud/files/${id}/download`, f.name))}>Download</Btn>
          {canPreview && <Btn variant="ghost" className="btn-small" loading={s.busy === 'pv'} onClick={() => show()}>Preview</Btn>}
          {(owner || f.access === 'edit') && !f.trashed && <><input ref={input} type="file" hidden onChange={(e) => { onNewVersion(id, [...e.target.files]); e.target.value = ''; onClose(); }} /><button type="button" className="btn btn-ghost btn-small" onClick={() => input.current?.click()}>Upload new version</button></>}
          {owner && <button type="button" className="btn btn-ghost btn-small" onClick={rename}>Rename</button>}
        </div>
        {preview && (preview.mime.startsWith('image/') ? <img src={preview.url} alt={f.name} style={{ maxWidth: '100%', borderRadius: 8 }} /> : preview.mime.startsWith('video/') ? <video src={preview.url} controls style={{ width: '100%' }} /> : preview.mime.startsWith('audio/') ? <audio src={preview.url} controls /> : preview.mime === 'application/pdf' ? <iframe title={f.name} src={preview.url} style={{ width: '100%', height: 420, border: 0, background: '#fff' }} /> : <iframe title={f.name} src={preview.url} style={{ width: '100%', height: 360, border: 0, background: '#fff' }} sandbox="" />)}
        {owner && !f.trashed && folders.length > 0 && <Field label="Folder"><select value={f.folder_id || ''} onChange={(e) => act('mv', () => api(`/cloud/files/${id}`, { method: 'PATCH', body: { folderId: e.target.value || null } }))}><option value="">No folder</option>{folders.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
        <b>Versions</b>
        {d.data.versions.map((v) => <div key={v.index} className="row small" style={{ alignItems: 'center' }}><span className="grow">{v.current ? '● ' : ''}{when(v.at)} · {size(v.size)}{v.by ? ` · ${v.by}` : ''}{v.note ? ` · ${v.note}` : ''}</span>
          {!v.current && <button type="button" className="btn btn-ghost btn-small" onClick={() => s.run('dl', () => download(`/cloud/files/${id}/download?v=${v.index}`, f.name))}>Get</button>}
          {!v.current && (owner || f.access === 'edit') && <Btn variant="ghost" className="btn-small" loading={s.busy === `v${v.index}`} onClick={() => confirmDo('Make this version the current one? The newer versions are kept.') && act(`v${v.index}`, () => api(`/cloud/files/${id}/restore-version`, { method: 'POST', body: { index: v.index } }), 'Restored')}>Restore</Btn>}
        </div>)}
        {owner && !f.trashed && <>
          <b>Sharing</b>
          <form className="row wrap" onSubmit={share}><input className="input grow" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Share with a phone number" aria-label="Phone number" /><label className="row small"><input type="checkbox" checked={edit} onChange={(e) => setEdit(e.target.checked)} /> Can add versions</label><Btn type="submit" className="btn-small" loading={s.busy === 'sh'} disabled={phone.replace(/\D/g, '').length < 9}>Share</Btn></form>
          <Btn variant="ghost" className="btn-small" loading={s.busy === 'ln'} onClick={makeLink}>Make a download link (30 days)</Btn>
          {link && <div className="row"><input className="input grow" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Download link" /><button type="button" className="btn btn-small btn-primary" onClick={() => navigator.clipboard?.writeText(link)}>Copy</button></div>}
          {d.data.shares.map((sh) => <div key={sh.id} className="row small" style={{ alignItems: 'center' }}><span className="grow">{sh.link ? 'Link' : sh.to}{sh.can_edit ? ' · can edit' : ''}{sh.expires_at ? ` · until ${when(sh.expires_at)}` : ''}</span>{sh.revoked ? <span className="muted">Turned off</span> : <Btn variant="ghost" className="btn-small" loading={s.busy === sh.id} onClick={() => act(sh.id, () => api(`/cloud/shares/${sh.id}`, { method: 'DELETE' }), 'Access removed')}>Turn off</Btn>}</div>)}
        </>}
        {owner && <div className="row wrap" style={{ marginTop: 6 }}>
          {f.trashed ? <><Btn variant="ghost" className="btn-small" loading={s.busy === 'rs'} onClick={() => act('rs', () => api(`/cloud/files/${id}`, { method: 'PATCH', body: { trashed: false } }), 'Restored from the trash')}>Restore from trash</Btn>
            <button type="button" className="btn btn-danger-soft btn-small" onClick={() => confirmDo(`Delete “${f.name}” and all its versions for ever?`) && s.run('del', async () => { await api(`/cloud/files/${id}`, { method: 'DELETE' }); onChanged(); onClose(); })}>Delete for ever</button></>
            : <button type="button" className="btn btn-danger-soft btn-small" onClick={() => s.run('tr', async () => { await api(`/cloud/files/${id}`, { method: 'PATCH', body: { trashed: true } }); onChanged(); onClose(); })}>Move to trash</button>}
        </div>}
        {s.ok && <span className="small" role="status">✓ {s.ok}</span>}<Alert>{s.err}</Alert>
      </>}</State>
    </div>
  </Sheet>;
}

/** /cloud/s/:token — a file someone shared by link. */
export function CloudLink() {
  const { token } = useParams(), d = useAsync(() => api(`/cloud/s/${encodeURIComponent(token)}`), [token]), s = useSave();
  return (
    <Page title={d.data?.name || 'Shared file'} subtitle={d.data?.owner ? `Shared by ${d.data.owner}` : 'Jamii Cloud'} back="/" nav={false}>
      <State loading={d.loading} error={d.error}>{d.data && <section className="card stack center">
        <Icon name={iconOf(d.data.mime)} size={36} /><b>{d.data.name}</b><span className="small muted">{size(d.data.size)}</span>
        <Btn loading={s.busy === 'dl'} onClick={() => s.run('dl', () => download(`/cloud/s/${encodeURIComponent(token)}/download`, d.data.name))}>Download</Btn>
        <Alert>{s.err}</Alert>
        <span className="small muted">Only open files from people you trust.</span>
      </section>}</State>
    </Page>
  );
}