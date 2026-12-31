/** v5 ERP back office: dashboard, products & promotions, stock, buying, customers, online orders, books, people & payroll, reports, settings. */
import { useState } from 'react';
import { Link, NavLink, useParams } from 'react-router-dom';
import { api, kes, fmtDate } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Field, Stat, useAsync , ListTools, downloadCsv, useSorted } from '../../components/ui.jsx';
import { Section, useForm, Msg, Bars } from '../../components/kit.jsx';

const SECTIONS = [
  ['', 'Today', null], ['pos', 'Till (POS)', ['admin', 'supervisor', 'cashier']], ['products', 'Products', ['admin', 'storekeeper', 'buyer']],
  ['stock', 'Stock', ['admin', 'storekeeper', 'supervisor']], ['buying', 'Buying', ['admin', 'buyer', 'storekeeper', 'accountant']], ['customers', 'Customers', null],
  ['orders', 'Online orders', null], ['books', 'Books', ['admin', 'accountant']], ['people', 'People & payroll', ['admin', 'hr']],
  ['reports', 'Reports', ['admin', 'accountant', 'supervisor']], ['settings', 'Settings', ['admin']],
];
const month0 = () => new Date().toISOString().slice(0, 8) + '01';
const today = () => new Date().toISOString().slice(0, 10);

export default function Erp() {
  const { section = '' } = useParams();
  const me = useAsync(() => api('/erp/me'), []);
  const { activeMerchant } = useAuth();
  const role = me.data?.role;
  const color = me.data?.merchant?.branding?.color;
  const Body = { '': Dashboard, products: Products, stock: Stock, buying: Buying, customers: Customers, orders: Orders, books: Books, people: People, reports: Reports, settings: Settings }[section] || Dashboard;
  return (
    <div className="erp" style={color ? { '--forest': color } : undefined}>
      <header className="erp-head"><Link to="/merchant" className="link">←</Link><b>{me.data?.merchant?.name || activeMerchant?.businessName || 'ERP'}</b><span className="pill">{role}</span></header>
      <nav className="erp-nav" aria-label="ERP sections">{SECTIONS.filter(([, , roles]) => !roles || roles.includes(role)).map(([k, l]) => (
        k === 'pos' ? <Link key={k} to="/erp/pos" className="erp-tab pos-tab">{l}</Link> : <NavLink key={k} to={`/erp/${k}`} end className={({ isActive }) => `erp-tab ${isActive ? 'on' : ''}`}>{l}</NavLink>
      ))}{['admin', 'storekeeper', 'supervisor'].includes(role) && <Link to="/erp/stocktake" className="erp-tab">Counts &amp; transfers</Link>}</nav>
      <main className="erp-main">
        {me.error && <Alert>{me.error}</Alert>}
        {me.data?.merchant?.status !== 'active' && me.data && <Alert kind="info">This business is not live yet: Jamii is opening its Jamii Wallet (KYC: {me.data.merchant.kycStatus}). You can set up products and staff now.</Alert>}
        {me.data && <Body me={me.data} />}
      </main>
    </div>
  );
}

function Dashboard({ me }) {
  const d = useAsync(() => api(`/erp/reports/sales?from=${today()}&to=${today()}`), []);
  const low = useAsync(() => api('/erp/products?low=true&limit=20'), []);
  const exp = useAsync(() => api('/erp/stock/expiring'), []);
  const ord = useAsync(() => api('/erp/orders'), []);
  const t = d.data?.totals;
  return (
    <div className="stack">
      {t && <div className="stats"><Stat label="Sales today" value={kes(t.total)} /><Stat label="Receipts" value={t.sales} /><Stat label="Average basket" value={kes(t.basket)} /></div>}
      {d.data?.hours?.length > 0 && <div className="card"><b>By hour</b><Bars rows={d.data.hours} label={(r) => `${String(r.hour).padStart(2, '0')}:00`} value={(r) => r.total} /></div>}
      {d.data?.tenders?.length > 0 && <div className="card"><b>How customers paid</b><Bars rows={d.data.tenders} label={(r) => r.method.replace('_', ' ')} value={(r) => r.amount} /></div>}
      <div className="grid-2">
        <Link to="/erp/stock" className="card"><b>{low.data?.items.length ?? '—'}</b> items at reorder level</Link>
        <Link to="/erp/stock" className="card"><b>{exp.data?.items.length ?? '—'}</b> batches expire in 30 days</Link>
        <Link to="/erp/orders" className="card"><b>{(ord.data?.items || []).filter((o) => ['paid', 'picking'].includes(o.status)).length}</b> online orders to pack</Link>
        <Link to="/erp/more" className="card"><b>More tools</b> labels, gift cards, hotel, county, school, transport</Link>
        <Link to="/merchant/wallet" className="card"><b>Wallet</b> {me.merchant.wallet ? 'Jamii Wallet ' + me.merchant.wallet : 'being opened'}</Link>
      </div>
    </div>
  );
}

// ---------------- products ----------------
const PRODUCT_SORTS = [['name', 'Name', (a, b) => a.name.localeCompare(b.name)], ['low', 'Lowest stock first', (a, b) => Number(a.qty) - Number(b.qty)], ['price', 'Price, high to low', (a, b) => Number(b.price) - Number(a.price)], ['sku', 'SKU', (a, b) => String(a.sku).localeCompare(String(b.sku))]];
function Products() {
  const [q, setQ] = useState('');
  const d = useAsync(() => api(`/erp/products?q=${encodeURIComponent(q)}`), [q]);
  const { sorted, sort, setSort } = useSorted(d.data?.items, PRODUCT_SORTS, 'erp-products');
  const cats = useAsync(() => api('/erp/categories'), []);
  const promos = useAsync(() => api('/erp/promotions'), []);
  const [edit, setEdit] = useState(null);
  const imp = useForm({ text: '' });
  const pr = useForm({ name: '', kind: 'percent', productId: '', categoryId: '', value: '', buyQty: '', getQty: '', endsAt: '' });
  const rows = imp.f.text.split('\n').map((l) => l.split(/\t|,/).map((x) => x.trim())).filter((r) => r[0] && r[1] && r[3])
    .map(([sku, name, category, price, cost, barcode, vat, openingQty]) => ({ sku, name, category: category || undefined, price: Number(price), cost: Number(cost || 0), barcodes: barcode ? [barcode] : undefined, vatRate: vat ? Number(vat) : 16, openingQty: openingQty ? Number(openingQty) : undefined }));
  return (
    <div className="stack">
      <div className="row gap"><input aria-label="Search products" placeholder="Search name, SKU or scan barcode" value={q} onChange={(e) => setQ(e.target.value)} /><Btn onClick={() => setEdit({})}>+ Product</Btn></div>
      {edit && <ProductForm p={edit} cats={cats.data?.items || []} onDone={() => { setEdit(null); d.reload(); cats.reload(); }} />}
      <ListTools count={sorted.length} what="products" sorts={PRODUCT_SORTS} sort={sort} setSort={setSort} onExport={() => downloadCsv('products', [['SKU', (p) => p.sku], ['Name', (p) => p.name], ['Category', (p) => p.category], ['Price', (p) => p.price], ['Cost', (p) => p.cost], ['Stock', (p) => p.qty], ['Unit', (p) => p.unit], ['Reorder at', (p) => p.reorder_level], ['Barcodes', (p) => (p.barcodes || []).join(' ')]], sorted)} />
      <table className="table"><thead><tr><th>Product</th><th className="num">Price</th><th className="num">Stock</th></tr></thead>
        <tbody>{sorted.map((p) => <tr key={p.id} onClick={() => setEdit(p)} className="as-btn"><td>{p.name}<div className="small muted">{p.sku} · {p.category || '—'}{p.barcodes ? ` · ${p.barcodes.join(', ')}` : ''}</div></td><td className="num">{kes(p.price)}</td>
          <td className={`num ${Number(p.qty) <= Number(p.reorder_level) && Number(p.reorder_level) > 0 ? 'text-bad' : ''}`}>{Number(p.qty)} {p.unit}</td></tr>)}</tbody></table>
      <Section title="Import from Excel">
        <Field label="Paste rows: SKU, name, category, price, cost, barcode, VAT%, opening stock"><textarea rows={5} {...imp.bind('text')} /></Field>
        <Btn loading={imp.busy} disabled={!rows.length} onClick={() => imp.run(async () => { const r = await api('/erp/products/import', { method: 'POST', body: { rows } }); d.reload(); return `Saved ${r.saved}${r.errors.length ? ` · ${r.errors.length} errors: ${r.errors.join('; ')}` : ''}`; })}>Import {rows.length}</Btn>
        <Msg msg={imp.msg} />
      </Section>
      <Section title="Promotions" badge={(promos.data?.items || []).filter((x) => x.active).length || null}>
        <div className="list">{(promos.data?.items || []).map((x) => <div key={x.id} className="list-row"><span>{x.name}<span className="small muted"> {x.product || x.category} · {x.kind}</span></span>
          <button className={`chip ${x.active ? 'on' : ''}`} onClick={async () => { await api(`/erp/promotions/${x.id}/toggle`, { method: 'POST' }); promos.reload(); }}>{x.active ? 'On' : 'Off'}</button></div>)}</div>
        <input aria-label="Promotion name" placeholder="e.g. 3 sodas for 250" {...pr.bind('name')} />
        <div className="row gap"><select aria-label="Kind" {...pr.bind('kind')}><option value="percent">% off</option><option value="fixed_price">Special price</option><option value="multibuy">Buy N for X</option><option value="bogo">Buy N get M free</option></select>
          <select aria-label="Category" {...pr.bind('categoryId')}><option value="">Category…</option>{(cats.data?.items || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <select aria-label="Product" {...pr.bind('productId')}><option value="">…or one product</option>{(d.data?.items || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <div className="row gap"><input aria-label="Value" type="number" placeholder={pr.f.kind === 'percent' ? '% off' : 'Price'} {...pr.bind('value', 'number')} />{['multibuy', 'bogo'].includes(pr.f.kind) && <input aria-label="Buy" type="number" placeholder="Buy N" {...pr.bind('buyQty', 'number')} />}{pr.f.kind === 'bogo' && <input aria-label="Get" type="number" placeholder="Get M" {...pr.bind('getQty', 'number')} />}<input aria-label="Ends" type="date" {...pr.bind('endsAt')} /></div>
        <Btn variant="ghost" onClick={() => pr.run(async () => { await api('/erp/promotions', { method: 'POST', body: { name: pr.f.name, kind: pr.f.kind, productId: pr.f.productId || undefined, categoryId: pr.f.categoryId || undefined, value: pr.f.value ? Number(pr.f.value) : undefined, buyQty: pr.f.buyQty ? Number(pr.f.buyQty) : undefined, getQty: pr.f.getQty ? Number(pr.f.getQty) : undefined, endsAt: pr.f.endsAt || undefined } }); promos.reload(); })}>Add promotion</Btn>
        <Msg msg={pr.msg} />
      </Section>
    </div>
  );
}
function ProductForm({ p, cats, onDone }) {
  const { f, msg, busy, run, bind } = useForm({ sku: p.sku || '', name: p.name || '', categoryId: p.category_id || '', category: '', unit: p.unit || 'pc', price: p.price ?? '', cost: p.cost ?? '', vatRate: p.vat_rate ?? 16,
    reorderLevel: p.reorder_level ?? 0, reorderQty: p.reorder_qty ?? 0, barcode: (p.barcodes || [])[0] || '', online: p.online ?? true, active: p.active ?? true, trackExpiry: p.track_expiry ?? false, openingQty: '' });
  return (
    <div className="card stack">
      <div className="row gap"><Field label="SKU"><input {...bind('sku')} /></Field><Field label="Barcode"><input {...bind('barcode')} /></Field></div>
      <Field label="Name"><input {...bind('name')} /></Field>
      <div className="row gap"><Field label="Category"><select {...bind('categoryId')}><option value="">New / none</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>{!f.categoryId && <Field label="New category"><input {...bind('category')} /></Field>}</div>
      <div className="row gap"><Field label="Price (incl. VAT)"><input type="number" {...bind('price', 'number')} /></Field><Field label="Cost"><input type="number" {...bind('cost', 'number')} /></Field><Field label="VAT %"><select {...bind('vatRate')}><option value="16">16</option><option value="8">8</option><option value="0">0 / exempt</option></select></Field></div>
      <div className="row gap"><Field label="Unit"><select {...bind('unit')}>{['pc', 'kg', 'g', 'l', 'ml', 'pack', 'box', 'm'].map((u) => <option key={u}>{u}</option>)}</select></Field><Field label="Reorder at"><input type="number" {...bind('reorderLevel', 'number')} /></Field><Field label="Order qty"><input type="number" {...bind('reorderQty', 'number')} /></Field></div>
      {!p.id && <Field label="Opening stock"><input type="number" {...bind('openingQty', 'number')} /></Field>}
      <div className="row gap small"><label className="check"><input type="checkbox" {...bind('online', 'checkbox')} /> Sell online</label><label className="check"><input type="checkbox" {...bind('trackExpiry', 'checkbox')} /> Track expiry</label><label className="check"><input type="checkbox" {...bind('active', 'checkbox')} /> Active</label></div>
      <div className="row gap"><Btn loading={busy} onClick={() => run(async () => {
        await api('/erp/products', { method: 'POST', body: { sku: f.sku, name: f.name, categoryId: f.categoryId || undefined, category: f.category || undefined, unit: f.unit, price: Number(f.price), cost: Number(f.cost || 0), vatRate: Number(f.vatRate),
          reorderLevel: Number(f.reorderLevel || 0), reorderQty: Number(f.reorderQty || 0), barcodes: f.barcode ? [f.barcode] : undefined, online: f.online, active: f.active, trackExpiry: f.trackExpiry, openingQty: f.openingQty ? Number(f.openingQty) : undefined, soldByWeight: ['kg', 'g'].includes(f.unit) } });
        onDone();
      })}>Save</Btn><Btn variant="ghost" onClick={onDone}>Close</Btn></div>
      <Msg msg={msg} />
    </div>
  );
}

// ---------------- stock ----------------
function Stock({ me }) {
  const low = useAsync(() => api('/erp/stock/reorder'), []);
  const exp = useAsync(() => api('/erp/stock/expiring'), []);
  const mv = useAsync(() => api('/erp/stock/movements'), []);
  const prods = useAsync(() => api('/erp/products?limit=2000'), []);
  const adj = useForm({ kind: 'count', productId: '', qty: '', note: '', branchId: me.branches[0]?.id });
  const tr = useForm({ fromBranchId: me.branches[0]?.id, toBranchId: me.branches[1]?.id || '', productId: '', qty: '' });
  return (
    <div className="stack">
      <Section title="Count, adjust or write off" open>
        <div className="chips">{[['count', 'Stock take (count)'], ['adjust', 'Adjust ±'], ['wastage', 'Damaged / expired']].map(([k, l]) => <button key={k} className={`chip ${adj.f.kind === k ? 'on' : ''}`} onClick={() => adj.setF({ ...adj.f, kind: k })}>{l}</button>)}</div>
        {me.branches.length > 1 && <select aria-label="Branch" {...adj.bind('branchId')}>{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
        <select aria-label="Product" {...adj.bind('productId')}><option value="">Product…</option>{(prods.data?.items || []).map((p) => <option key={p.id} value={p.id}>{p.name} ({Number(p.qty)})</option>)}</select>
        <div className="row gap"><input aria-label="Quantity" type="number" placeholder={adj.f.kind === 'count' ? 'Counted' : 'Quantity'} {...adj.bind('qty', 'number')} /><input aria-label="Note" placeholder="Reason" {...adj.bind('note')} /></div>
        <Btn onClick={() => adj.run(async () => { const r = await api('/erp/stock/adjust', { method: 'POST', body: { kind: adj.f.kind, branchId: adj.f.branchId, note: adj.f.note || undefined, lines: [{ productId: adj.f.productId, qty: Number(adj.f.qty) }] } }); prods.reload(); mv.reload(); return r.lossValue ? `Loss recorded: ${kes(r.lossValue)}` : 'Saved'; })}>Save</Btn>
        <Msg msg={adj.msg} />
      </Section>
      {me.branches.length > 1 && <Section title="Move stock between branches">
        <div className="row gap"><select aria-label="From" {...tr.bind('fromBranchId')}>{me.branches.map((b) => <option key={b.id} value={b.id}>From {b.name}</option>)}</select><select aria-label="To" {...tr.bind('toBranchId')}>{me.branches.map((b) => <option key={b.id} value={b.id}>To {b.name}</option>)}</select></div>
        <div className="row gap"><select aria-label="Product" {...tr.bind('productId')}><option value="">Product…</option>{(prods.data?.items || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select><input aria-label="Qty" type="number" {...tr.bind('qty', 'number')} /></div>
        <Btn onClick={() => tr.run(async () => { const r = await api('/erp/stock/transfer', { method: 'POST', body: { fromBranchId: tr.f.fromBranchId, toBranchId: tr.f.toBranchId, lines: [{ productId: tr.f.productId, qty: Number(tr.f.qty) }] } }); return `Moved (${r.ref})`; })}>Move</Btn><Msg msg={tr.msg} />
      </Section>}
      <Section title="To reorder" badge={low.data?.items.length || null}>
        <table className="table"><tbody>{(low.data?.items || []).map((p) => <tr key={p.id}><td>{p.name}<div className="small muted">{p.supplier || 'no supplier'}</div></td><td className="num">{Number(p.qty)} left</td><td className="num">order {Number(p.reorder_qty) || '—'}</td></tr>)}</tbody></table>
        <Link to="/erp/buying" className="link small">Make purchase orders →</Link>
      </Section>
      <Section title="Expiring within 30 days" badge={exp.data?.items.length || null}>
        <div className="list">{(exp.data?.items || []).map((b) => <div key={b.id} className="list-row"><span>{b.name}<span className="small muted"> {b.batch_no || ''} · {b.branch}</span></span><span className="text-bad">{String(b.expiry).slice(0, 10)} · {Number(b.qty)}</span></div>)}</div>
      </Section>
      <Section title="Stock movements">
        <div className="list">{(mv.data?.items || []).slice(0, 60).map((m) => <div key={m.id} className="list-row"><span className="small">{fmtDate(m.created_at)} · {m.name} · {m.kind} {m.ref || ''}</span><span className={Number(m.qty) < 0 ? 'text-bad' : 'text-ok'}>{Number(m.qty) > 0 ? '+' : ''}{Number(m.qty)}</span></div>)}</div>
      </Section>
    </div>
  );
}

// ---------------- buying ----------------
function Buying({ me }) {
  const sup = useAsync(() => api('/erp/suppliers'), []);
  const pos = useAsync(() => api('/erp/purchase-orders'), []);
  const bills = useAsync(() => api('/erp/supplier-bills').catch(() => ({ items: [] })), []);
  const prods = useAsync(() => api('/erp/products?limit=2000'), []);
  const ns = useForm({ name: '', phone: '', payTo: 'phone', account: '', jamiiTill: '', termsDays: '30' });
  const po = useForm({ supplierId: '', lines: [{ productId: '', qty: '', unitCost: '' }] });
  const grn = useForm({ poId: '', supplierId: '', supplierInvoiceNo: '', lines: [{ productId: '', qty: '', unitCost: '', expiry: '' }] });
  const pay = useForm({ code: '' });
  const [dev, setDev] = useState('');
  const LineRows = ({ form, withExpiry }) => (
    <>{form.f.lines.map((l, k) => (
      <div key={k} className="row gap">
        <select aria-label="Product" value={l.productId} onChange={(e) => { const p = (prods.data?.items || []).find((x) => x.id === e.target.value); form.setF({ ...form.f, lines: form.f.lines.map((x, j) => (j === k ? { ...x, productId: e.target.value, unitCost: x.unitCost || p?.cost || '' } : x)) }); }}>
          <option value="">Product…</option>{(prods.data?.items || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <input aria-label="Qty" type="number" placeholder="Qty" style={{ width: 70 }} value={l.qty} onChange={(e) => form.setF({ ...form.f, lines: form.f.lines.map((x, j) => (j === k ? { ...x, qty: e.target.value } : x)) })} />
        <input aria-label="Unit cost" type="number" placeholder="Cost" style={{ width: 80 }} value={l.unitCost} onChange={(e) => form.setF({ ...form.f, lines: form.f.lines.map((x, j) => (j === k ? { ...x, unitCost: e.target.value } : x)) })} />
        {withExpiry && <input aria-label="Expiry" type="date" value={l.expiry} onChange={(e) => form.setF({ ...form.f, lines: form.f.lines.map((x, j) => (j === k ? { ...x, expiry: e.target.value } : x)) })} />}
      </div>))}
      <button className="link small" onClick={() => form.setF({ ...form.f, lines: [...form.f.lines, { productId: '', qty: '', unitCost: '', expiry: '' }] })}>+ line</button></>
  );
  const clean = (lines) => lines.filter((l) => l.productId && Number(l.qty) > 0).map((l) => ({ productId: l.productId, qty: Number(l.qty), unitCost: Number(l.unitCost || 0), ...(l.expiry ? { expiry: l.expiry } : {}) }));
  return (
    <div className="stack">
      <Section title="Receive goods (GRN)" open>
        <select aria-label="Purchase order" value={grn.f.poId} onChange={(e) => { const o = (pos.data?.items || []).find((x) => x.id === e.target.value); grn.setF({ ...grn.f, poId: e.target.value, supplierId: o?.supplier_id || grn.f.supplierId, lines: o ? o.lines.map((l) => ({ productId: l.productId, qty: l.qty, unitCost: l.unitCost, expiry: '' })) : grn.f.lines }); }}>
          <option value="">No purchase order</option>{(pos.data?.items || []).filter((o) => ['sent', 'partly_received'].includes(o.status)).map((o) => <option key={o.id} value={o.id}>{o.po_no} · {o.supplier}</option>)}</select>
        <div className="row gap"><select aria-label="Supplier" {...grn.bind('supplierId')}><option value="">Supplier…</option>{(sup.data?.items || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select><input aria-label="Supplier invoice no." placeholder="Their invoice no." {...grn.bind('supplierInvoiceNo')} /></div>
        <LineRows form={grn} withExpiry />
        <Btn onClick={() => grn.run(async () => { const r = await api('/erp/grn', { method: 'POST', body: { supplierId: grn.f.supplierId, poId: grn.f.poId || undefined, supplierInvoiceNo: grn.f.supplierInvoiceNo || undefined, branchId: me.branches[0]?.id, lines: clean(grn.f.lines) } }); pos.reload(); bills.reload(); return `Received ${r.grn.grn_no}: ${kes(r.grn.total)} added to stock and to supplier bills`; })}>Receive into stock</Btn>
        <Msg msg={grn.msg} />
      </Section>
      <Section title="Supplier bills (pay from your wallet)" badge={(bills.data?.items || []).filter((b) => b.status !== 'paid').length || null}>
        <div className="row gap"><Btn variant="ghost" onClick={async () => { const r = await api('/erp/supplier-bills/otp', { method: 'POST' }); if (r.devCode) setDev(r.devCode); }}>Get code</Btn><input aria-label="Code" inputMode="numeric" placeholder="WhatsApp code" {...pay.bind('code')} /></div>
        {dev && <span className="muted small">Test code: {dev}</span>}
        <div className="list">{(bills.data?.items || []).map((b) => <div key={b.id} className="list-row"><div>{b.supplier}<div className="small muted">{b.bill_no || b.grn_no} · due {String(b.due_date || '').slice(0, 10)}</div></div>
          <span>{kes(Number(b.amount) - Number(b.paid))} {b.status !== 'paid' ? <Btn className="btn-small" onClick={() => pay.run(async () => { const r = await api(`/erp/supplier-bills/${b.id}/pay`, { method: 'POST', body: { code: pay.f.code } }); bills.reload(); return `Paid ${kes(r.amount)}`; })}>Pay</Btn> : <span className="pill pill-ok">paid</span>}</span></div>)}</div>
        <Msg msg={pay.msg} />
      </Section>
      <Section title="Purchase orders">
        <div className="list">{(pos.data?.items || []).map((o) => <div key={o.id} className="list-row"><span>{o.po_no} · {o.supplier}<span className="small muted"> {fmtDate(o.created_at)}</span></span>
          <span>{kes(o.total)} {o.status === 'draft' ? <Btn className="btn-small" onClick={async () => { await api(`/erp/purchase-orders/${o.id}/approve`, { method: 'POST' }).catch((e) => alert(e.message)); pos.reload(); }}>Approve & WhatsApp</Btn> : <span className="pill">{o.status}</span>}</span></div>)}</div>
        <select aria-label="Supplier" {...po.bind('supplierId')}><option value="">Supplier…</option>{(sup.data?.items || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <LineRows form={po} />
        <Btn variant="ghost" onClick={() => po.run(async () => { const r = await api('/erp/purchase-orders', { method: 'POST', body: { supplierId: po.f.supplierId, lines: clean(po.f.lines) } }); pos.reload(); return `Draft ${r.po.po_no} — another person approves it`; })}>Create order</Btn>
        <Msg msg={po.msg} />
      </Section>
      <Section title="Suppliers">
        <div className="list">{(sup.data?.items || []).map((s) => <div key={s.id} className="list-row"><span>{s.name}<span className="small muted"> {s.channel === 'JAMII' ? `Jamii ${s.account}` : `${s.channel} ${s.account}`}</span></span><span>owe {kes(s.owed)}</span></div>)}</div>
        <div className="row gap"><input aria-label="Name" placeholder="Supplier name" {...ns.bind('name')} /><input aria-label="Phone" inputMode="tel" placeholder="Phone" {...ns.bind('phone')} /></div>
        <div className="row gap"><select aria-label="Pay to" {...ns.bind('payTo')}><option value="phone">M-Pesa phone</option><option value="jamii">Jamii business (wallet to wallet)</option><option value="PAYBILL">Paybill</option><option value="TILL">Till</option></select>
          {ns.f.payTo === 'jamii' ? <input aria-label="Till code" placeholder="Their Jamii till code" {...ns.bind('jamiiTill')} /> : <input aria-label="Account" placeholder={ns.f.payTo === 'PAYBILL' ? '123456#account' : 'Number'} {...ns.bind('account')} />}</div>
        <Btn variant="ghost" onClick={() => ns.run(async () => { await api('/erp/suppliers', { method: 'POST', body: { name: ns.f.name, phone: ns.f.phone || undefined, payTo: ns.f.payTo, account: ns.f.account || undefined, jamiiTill: ns.f.jamiiTill || undefined, termsDays: Number(ns.f.termsDays) } }); sup.reload(); })}>Add supplier</Btn>
        <Msg msg={ns.msg} />
      </Section>
    </div>
  );
}

// ---------------- customers ----------------
function Customers() {
  const [q, setQ] = useState('');
  const d = useAsync(() => api(`/erp/customers?q=${encodeURIComponent(q)}`), [q]);
  const { f, msg, run, bind } = useForm({ name: '', phone: '', creditLimit: '0', kraPin: '' });
  return (
    <div className="stack">
      <input aria-label="Search" placeholder="Search customers" value={q} onChange={(e) => setQ(e.target.value)} />
      <table className="table"><thead><tr><th>Customer</th><th className="num">Points</th><th className="num">Owes</th></tr></thead>
        <tbody>{(d.data?.items || []).map((c) => <tr key={c.id}><td>{c.name}<div className="small muted">{c.phone}{Number(c.credit_limit) > 0 ? ` · limit ${kes(c.credit_limit)}` : ''}</div></td><td className="num">{c.points}</td><td className="num">{kes(c.balance)}</td></tr>)}</tbody></table>
      <Section title="Add / give credit">
        <div className="row gap"><input aria-label="Name" placeholder="Name" {...bind('name')} /><input aria-label="Phone" inputMode="tel" placeholder="Phone" {...bind('phone')} /></div>
        <div className="row gap"><input aria-label="Credit limit" type="number" placeholder="Credit limit" {...bind('creditLimit', 'number')} /><input aria-label="KRA PIN" placeholder="KRA PIN (for invoices)" {...bind('kraPin')} /></div>
        <Btn onClick={() => run(async () => { await api('/erp/customers', { method: 'POST', body: { name: f.name, phone: f.phone || undefined, creditLimit: Number(f.creditLimit || 0), kraPin: f.kraPin || undefined } }); d.reload(); })}>Save</Btn><Msg msg={msg} />
      </Section>
    </div>
  );
}

// ---------------- online orders ----------------
function Orders() {
  const d = useAsync(() => api('/erp/orders'), []);
  const { msg, run } = useForm({});
  const next = { paid: 'picking', picking: 'ready', ready: 'completed' };
  return (
    <div className="stack">
      {(d.data?.items || []).map((o) => (
        <div key={o.id} className="card stack">
          <div className="row between"><b>{o.order_no}</b><span className={`pill ${o.status === 'paid' ? 'pill-ok' : ''}`}>{o.status.replace(/_/g, ' ')}</span></div>
          <div className="small">{o.name || o.phone} · {o.fulfilment}{o.address ? ` · ${o.address}` : ''} · {kes(o.total)}</div>
          <ul className="small">{o.lines.map((l, k) => <li key={k}>{Number(l.qty)} × {l.name}</li>)}</ul>
          <div className="row gap">{next[o.status] && <Btn className="btn-small" onClick={() => run(async () => { await api(`/erp/orders/${o.id}/status`, { method: 'POST', body: { status: next[o.status] } }); d.reload(); })}>Mark {next[o.status]}</Btn>}
            {o.status === 'ready' && o.fulfilment === 'delivery' && <Btn className="btn-small" variant="ghost" onClick={() => run(async () => { await api(`/erp/orders/${o.id}/status`, { method: 'POST', body: { status: 'out_for_delivery' } }); d.reload(); })}>Send rider</Btn>}</div>
        </div>
      ))}
      {d.data && !d.data.items.length && <p className="muted">No online orders this week. Your shop page: /s/&lt;your app name&gt;</p>}
      <Msg msg={msg} />
    </div>
  );
}

// ---------------- books ----------------
function Books() {
  const [range, setRange] = useState({ from: month0(), to: today() });
  const pl = useAsync(() => api(`/erp/reports/pl?from=${range.from}&to=${range.to}`), [range.from, range.to]);
  const bs = useAsync(() => api(`/erp/reports/balance-sheet?asOf=${range.to}`), [range.to]);
  const vat = useAsync(() => api(`/erp/reports/vat?from=${range.from}&to=${range.to}`), [range.from, range.to]);
  const tb = useAsync(() => api(`/erp/reports/trial-balance?from=${range.from}&to=${range.to}`), [range.from, range.to]);
  const ex = useForm({ accountKey: 'rent', amount: '', paidFrom: 'wallet', memo: '' });
  return (
    <div className="stack statement">
      <div className="row gap no-print"><input aria-label="From" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /><input aria-label="To" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /><Btn variant="ghost" onClick={() => window.print()}>Print</Btn></div>
      {pl.data && <div className="card"><b>Profit & loss</b>
        <table className="table"><tbody>{pl.data.income.filter((a) => a.amount).map((a) => <tr key={a.code}><td>{a.name}</td><td className="num">{kes(a.amount)}</td></tr>)}
          <tr><td><b>Income</b></td><td className="num"><b>{kes(pl.data.totalIncome)}</b></td></tr>
          {pl.data.expenses.filter((a) => a.amount).map((a) => <tr key={a.code}><td>{a.name}</td><td className="num">({kes(a.amount)})</td></tr>)}
          <tr><td><b>{pl.data.profit >= 0 ? 'Profit' : 'Loss'}</b></td><td className={`num ${pl.data.profit >= 0 ? 'text-ok' : 'text-bad'}`}><b>{kes(pl.data.profit)}</b></td></tr></tbody></table></div>}
      {bs.data && <div className="card"><b>Balance sheet at {range.to}</b>
        <table className="table"><tbody>{bs.data.assets.filter((a) => a.amount).map((a) => <tr key={a.code}><td>{a.name}</td><td className="num">{kes(a.amount)}</td></tr>)}
          <tr><td><b>Assets</b></td><td className="num"><b>{kes(bs.data.totalAssets)}</b></td></tr>
          {bs.data.liabilities.filter((a) => a.amount).map((a) => <tr key={a.code}><td>{a.name}</td><td className="num">{kes(a.amount)}</td></tr>)}
          <tr><td><b>Liabilities</b></td><td className="num"><b>{kes(bs.data.totalLiabilities)}</b></td></tr>
          <tr><td><b>Equity (incl. profit to date)</b></td><td className="num"><b>{kes(bs.data.totalEquity)}</b></td></tr></tbody></table>
        <span className={`small ${Math.abs(bs.data.totalAssets - bs.data.totalLiabilities - bs.data.totalEquity) < 1 ? 'text-ok' : 'text-bad'}`}>{Math.abs(bs.data.totalAssets - bs.data.totalLiabilities - bs.data.totalEquity) < 1 ? 'Balances ✓' : 'Does not balance — check manual journals'}</span></div>}
      {vat.data && <div className="card"><b>VAT on sales</b><div className="small">Output VAT {kes(vat.data.outputVat)} on {kes(vat.data.gross)} gross</div>{vat.data.byRate.map((r) => <div key={r.vat_rate} className="small">{Number(r.vat_rate)}%: {kes(r.gross)}</div>)}</div>}
      <Section title="Record an expense">
        <div className="row gap"><select aria-label="Type" {...ex.bind('accountKey')}><option value="rent">Rent</option><option value="utilities">Electricity & water</option><option value="transport">Transport & fuel</option><option value="fees">Bank & Jamii fees</option><option value="other_expense">Other</option></select>
          <select aria-label="Paid from" {...ex.bind('paidFrom')}><option value="wallet">Jamii Wallet</option><option value="cash">Cash</option><option value="creditors">Not paid yet</option></select></div>
        <div className="row gap"><input aria-label="Amount" type="number" placeholder="Amount" {...ex.bind('amount', 'number')} /><input aria-label="What for" placeholder="What for" {...ex.bind('memo')} /></div>
        <Btn onClick={() => ex.run(async () => { await api('/erp/expenses', { method: 'POST', body: { accountKey: ex.f.accountKey, amount: Number(ex.f.amount), paidFrom: ex.f.paidFrom, memo: ex.f.memo || 'Expense' } }); pl.reload(); bs.reload(); })}>Save</Btn><Msg msg={ex.msg} />
      </Section>
      <Section title="Trial balance">
        <table className="table"><thead><tr><th>Account</th><th className="num">Debit</th><th className="num">Credit</th></tr></thead>
          <tbody>{(tb.data?.items || []).filter((a) => Number(a.debit) || Number(a.credit)).map((a) => <tr key={a.code}><td>{a.code} {a.name}</td><td className="num">{kes(a.debit)}</td><td className="num">{kes(a.credit)}</td></tr>)}</tbody></table>
      </Section>
    </div>
  );
}

// ---------------- people & payroll ----------------
function People() {
  const emps = useAsync(() => api('/erp/employees'), []);
  const runs = useAsync(() => api('/erp/payruns'), []);
  const lv = useAsync(() => api('/erp/leave'), []);
  const e = useForm({ name: '', phone: '', idNumber: '', kraPin: '', jobTitle: '', basicSalary: '', allowances: '0' });
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [open, setOpen] = useState(null);
  const slip = useAsync(() => (open ? api(`/erp/payruns/${open}`) : Promise.resolve(null)), [open]);
  const appr = useForm({ code: '' });
  const [dev, setDev] = useState('');
  const prev = useAsync(() => (e.f.basicSalary ? api(`/erp/payroll/preview?gross=${Number(e.f.basicSalary) + Number(e.f.allowances || 0)}`) : Promise.resolve(null)), [e.f.basicSalary, e.f.allowances]);
  return (
    <div className="stack">
      <Section title="Payroll" open>
        <div className="row gap"><input aria-label="Month" type="month" value={period} onChange={(ev) => setPeriod(ev.target.value)} /><Btn onClick={() => appr.run(async () => { const r = await api('/erp/payruns', { method: 'POST', body: { period } }); runs.reload(); setOpen(r.payrun.id); return `Draft: ${r.payrun.totals.count} staff, net ${kes(r.payrun.totals.net)}`; })}>Prepare payroll</Btn></div>
        <div className="list">{(runs.data?.items || []).map((r) => <button key={r.id} className="list-row" onClick={() => setOpen(r.id)}><span>{r.period} <span className="pill">{r.status}</span></span><span>net {kes(r.totals.net)} · PAYE {kes(r.totals.paye)}</span></button>)}</div>
        {slip.data && <div className="card statement">
          <b>Payroll {slip.data.payrun.period}</b>
          <table className="table small"><thead><tr><th>Name</th><th className="num">Gross</th><th className="num">NSSF</th><th className="num">SHIF</th><th className="num">Housing</th><th className="num">PAYE</th><th className="num">Net</th><th /></tr></thead>
            <tbody>{slip.data.slips.map((s) => <tr key={s.id}><td>{s.name}</td><td className="num">{Number(s.gross).toLocaleString()}</td><td className="num">{Number(s.nssf).toLocaleString()}</td><td className="num">{Number(s.shif).toLocaleString()}</td><td className="num">{Number(s.housing).toLocaleString()}</td><td className="num">{Number(s.paye).toLocaleString()}</td><td className="num"><b>{Number(s.net).toLocaleString()}</b></td><td className="small">{s.pay_status}</td></tr>)}</tbody></table>
          {slip.data.payrun.status === 'draft' && <div className="row gap no-print">
            <Btn variant="ghost" onClick={async () => { const r = await api(`/erp/payruns/${open}/otp`, { method: 'POST' }).catch((er) => ({ err: er.message })); if (r.devCode) setDev(r.devCode); if (r.err) alert(r.err); }}>Get approval code</Btn>
            <input aria-label="Code" inputMode="numeric" placeholder="Code" {...appr.bind('code')} />
            <Btn onClick={() => appr.run(async () => { const r = await api(`/erp/payruns/${open}/approve`, { method: 'POST', body: { code: appr.f.code } }); runs.reload(); slip.reload(); return `Approved. Salaries sent to ${r.sent} of ${r.total} staff from your wallet.`; })}>Approve & pay</Btn></div>}
          {dev && <span className="muted small">Test code: {dev}</span>}
          <span className="muted small no-print">Rates: PAYE bands 10–35% with KES 2,400 relief, SHIF 2.75% (min 300), Housing levy 1.5%, NSSF 6% up to KES 108,000. Change them in Settings if the law changes.</span>
          <Btn variant="ghost" className="no-print" onClick={() => window.print()}>Print payslips</Btn>
        </div>}
        <Msg msg={appr.msg} />
      </Section>
      <Section title="Staff" badge={(emps.data?.items || []).filter((x) => x.active).length}>
        <table className="table"><tbody>{(emps.data?.items || []).map((x) => <tr key={x.id}><td>{x.name}<div className="small muted">{x.job_title} · {x.phone} · {Number(x.leave_days)} leave days</div></td><td className="num">{kes(Number(x.basic_salary) + Number(x.allowances))}</td></tr>)}</tbody></table>
        <div className="row gap"><input aria-label="Name" placeholder="Name" {...e.bind('name')} /><input aria-label="Phone" inputMode="tel" placeholder="Phone (salary goes here)" {...e.bind('phone')} /></div>
        <div className="row gap"><input aria-label="ID" placeholder="ID no." {...e.bind('idNumber')} /><input aria-label="KRA PIN" placeholder="KRA PIN" {...e.bind('kraPin')} /><input aria-label="Job" placeholder="Job title" {...e.bind('jobTitle')} /></div>
        <div className="row gap"><input aria-label="Basic salary" type="number" placeholder="Basic salary" {...e.bind('basicSalary', 'number')} /><input aria-label="Allowances" type="number" placeholder="Allowances" {...e.bind('allowances', 'number')} /></div>
        {prev.data && <span className="small">Take-home {kes(prev.data.net)} (PAYE {kes(prev.data.paye)}, NSSF {kes(prev.data.nssf)}, SHIF {kes(prev.data.shif)}, housing {kes(prev.data.housing)})</span>}
        <Btn onClick={() => e.run(async () => { await api('/erp/employees', { method: 'POST', body: { name: e.f.name, phone: e.f.phone, idNumber: e.f.idNumber || undefined, kraPin: e.f.kraPin || undefined, jobTitle: e.f.jobTitle || undefined, basicSalary: Number(e.f.basicSalary), allowances: Number(e.f.allowances || 0) } }); emps.reload(); })}>Add staff</Btn>
        <Msg msg={e.msg} />
      </Section>
      <Section title="Leave">
        <div className="list">{(lv.data?.items || []).map((l) => <div key={l.id} className="list-row"><span>{l.name}<span className="small muted"> {l.kind} {String(l.from_date).slice(0, 10)} → {String(l.to_date).slice(0, 10)} ({Number(l.days)}d)</span></span>
          {l.status === 'pending' ? <span className="row gap"><button className="link" onClick={async () => { await api(`/erp/leave/${l.id}/approved`, { method: 'POST' }); lv.reload(); emps.reload(); }}>Approve</button><button className="link" onClick={async () => { await api(`/erp/leave/${l.id}/rejected`, { method: 'POST' }); lv.reload(); }}>Reject</button></span> : <span className="pill">{l.status}</span>}</div>)}</div>
        <LeaveForm emps={emps.data?.items || []} onDone={lv.reload} />
      </Section>
    </div>
  );
}
function LeaveForm({ emps, onDone }) {
  const { f, msg, run, bind } = useForm({ employeeId: '', kind: 'annual', from: '', to: '' });
  return <><div className="row gap"><select aria-label="Staff" {...bind('employeeId')}><option value="">Staff…</option>{emps.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><select aria-label="Kind" {...bind('kind')}>{['annual', 'sick', 'maternity', 'paternity', 'compassionate', 'unpaid'].map((k) => <option key={k}>{k}</option>)}</select></div>
    <div className="row gap"><input aria-label="From" type="date" {...bind('from')} /><input aria-label="To" type="date" {...bind('to')} /><Btn variant="ghost" onClick={() => run(async () => { await api('/erp/leave', { method: 'POST', body: f }); onDone(); })}>Request</Btn></div><Msg msg={msg} /></>;
}

// ---------------- reports ----------------
function Reports({ me }) {
  const [range, setRange] = useState({ from: month0(), to: today() });
  const s = useAsync(() => api(`/erp/reports/sales?from=${range.from}&to=${range.to}`), [range.from, range.to]);
  const st = useAsync(() => api('/erp/reports/stock'), []);
  const g = useAsync(() => (me.merchant && me.merchant.group ? api(`/erp/reports/group?from=${range.from}&to=${range.to}`) : api(`/erp/reports/group?from=${range.from}&to=${range.to}`).catch(() => null)), [range.from, range.to]);
  const x = s.data;
  return (
    <div className="stack">
      <div className="row gap"><input aria-label="From" type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /><input aria-label="To" type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></div>
      {x && <>
        <div className="stats"><Stat label="Sales" value={kes(x.totals.total)} /><Stat label="Receipts" value={x.totals.sales} /><Stat label="Discounts given" value={kes(x.totals.discount)} /></div>
        <div className="card"><b>Per day</b><Bars rows={x.days} label={(r) => r.day.slice(5)} value={(r) => r.total} /></div>
        <div className="card"><b>Top products</b><table className="table"><thead><tr><th>Product</th><th className="num">Qty</th><th className="num">Sales</th><th className="num">Margin</th></tr></thead>
          <tbody>{x.products.map((p) => <tr key={p.name}><td>{p.name}</td><td className="num">{Number(p.qty)}</td><td className="num">{kes(p.sales)}</td><td className="num">{kes(p.margin)}</td></tr>)}</tbody></table></div>
        <div className="card"><b>Categories</b><Bars rows={x.categories} label={(r) => r.name} value={(r) => r.sales} /></div>
        <div className="card"><b>Cashiers</b><Bars rows={x.cashiers} label={(r) => r.name} value={(r) => r.total} /></div>
        {x.branches.length > 1 && <div className="card"><b>Branches</b><Bars rows={x.branches} label={(r) => r.name} value={(r) => r.total} /></div>}
      </>}
      {st.data && <>
        <div className="card"><b>Stock value</b>{st.data.valuation.map((v) => <div key={v.branch} className="row between small"><span>{v.branch}</span><span>{kes(v.value)} at cost · {kes(v.retail)} at price · {v.low} low</span></div>)}</div>
        <div className="card"><b>Not selling (30 days)</b>{st.data.slow.map((p) => <div key={p.name} className="row between small"><span>{p.name}</span><span>{Number(p.qty)} in stock</span></div>)}</div>
        <div className="card"><b>Losses (30 days)</b>{st.data.shrink.map((p) => <div key={p.name} className="row between small"><span>{p.name}</span><span className="text-bad">{kes(p.value)}</span></div>)}</div>
      </>}
      {g.data?.companies && <div className="card"><b>Group: {g.data.group}</b><Bars rows={g.data.companies} label={(r) => r.business_name} value={(r) => r.total} /></div>}
    </div>
  );
}

// ---------------- settings ----------------
function Settings({ me }) {
  const tills = useAsync(() => api('/erp/tills'), []);
  const s = me.merchant.settings || {};
  const t = useForm({ name: '', branchId: me.branches[0]?.id });
  const f = useForm({ receiptHeader: s.receiptHeader || '', receiptFooter: s.receiptFooter || 'Thank you for shopping with us!', pointsPer100: s.pointsPer100 ?? 1, pointValue: s.pointValue ?? 1, deliveryFee: s.deliveryFee ?? 0, onlineStore: s.onlineStore ?? me.merchant.kind === 'supermarket' });
  return (
    <div className="stack">
      <Section title="Tills" open>
        <div className="list">{(tills.data?.items || []).map((x) => <div key={x.id} className="list-row"><span>{x.name} <span className="small muted">{x.branch}</span></span><span className="small">{x.open_session ? 'open' : 'closed'}</span></div>)}</div>
        <div className="row gap"><input aria-label="Till name" placeholder="e.g. Till 1" {...t.bind('name')} />{me.branches.length > 1 && <select aria-label="Branch" {...t.bind('branchId')}>{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
          <Btn onClick={() => t.run(async () => { await api('/erp/tills', { method: 'POST', body: { name: t.f.name, branchId: t.f.branchId } }); tills.reload(); })}>Add till</Btn></div>
        <Msg msg={t.msg} />
      </Section>
      <Section title="Receipts, loyalty, online shop" open>
        <Field label="Receipt header (address, phone)"><input {...f.bind('receiptHeader')} /></Field>
        <Field label="Receipt footer"><input {...f.bind('receiptFooter')} /></Field>
        <div className="row gap"><Field label="Points per KES 100"><input type="number" {...f.bind('pointsPer100', 'number')} /></Field><Field label="KES per point"><input type="number" {...f.bind('pointValue', 'number')} /></Field><Field label="Delivery fee"><input type="number" {...f.bind('deliveryFee', 'number')} /></Field></div>
        <label className="check"><input type="checkbox" {...f.bind('onlineStore', 'checkbox')} /> Online shop on</label>
        <Btn onClick={() => f.run(async () => { await api('/erp/settings', { method: 'PUT', body: { ...f.f, pointsPer100: Number(f.f.pointsPer100), pointValue: Number(f.f.pointValue), deliveryFee: Number(f.f.deliveryFee) } }); return 'Saved'; })}>Save</Btn>
        <Msg msg={f.msg} />
      </Section>
      <p className="small">Staff logins (Gmail) and roles are set by Jamii when your business is registered; ask Jamii support to add or remove people. Branches are in Business → Branches.</p>
    </div>
  );
}