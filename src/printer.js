/**
 * Bluetooth receipt printers (58mm/80mm ESC/POS thermal printers) via Web Bluetooth.
 * Works in Chrome on Android. Pair once in Merchant → Printer; Jamii reconnects while the app is open.
 * (Built-in printers of some Android POS terminals are not reachable from a web page — use a
 *  Bluetooth printer, or the native app build.)
 */
const SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb', // most cheap BLE thermal printers
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
];

let device = null;
let characteristic = null;

export const printerSupported = () => typeof navigator !== 'undefined' && !!navigator.bluetooth;
export const printerName = () => device?.name || null;
export const printerConnected = () => !!characteristic && !!device?.gatt?.connected;

async function findWritable(server) {
  for (const uuid of SERVICES) {
    try {
      const svc = await server.getPrimaryService(uuid);
      for (const ch of await svc.getCharacteristics()) {
        if (ch.properties.write || ch.properties.writeWithoutResponse) return ch;
      }
    } catch { /* try next */ }
  }
  throw new Error('This printer is not supported (no writable ESC/POS channel found)');
}

export async function connectPrinter() {
  if (!printerSupported()) throw new Error('Bluetooth printing needs Chrome on Android');
  device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
  device.addEventListener('gattserverdisconnected', () => { characteristic = null; });
  const server = await device.gatt.connect();
  characteristic = await findWritable(server);
  try { localStorage.setItem('tt_printer', device.name || 'printer'); } catch { /* ignore */ }
  return device.name;
}

async function ensure() {
  if (printerConnected()) return;
  if (device?.gatt) { characteristic = await findWritable(await device.gatt.connect()); return; }
  throw new Error('Connect a printer first (Merchant → Printer)');
}

// ---- ESC/POS encoding ----
const ESC = 0x1b, GS = 0x1d;
const enc = new TextEncoder();
const ascii = (s) => enc.encode(String(s).normalize('NFKD').replace(/[^\x20-\x7E\n]/g, ''));

export function buildReceipt(r, width = 32) {
  const line = (l = '', rgt = '') => {
    const space = Math.max(1, width - l.length - rgt.length);
    return (l + ' '.repeat(space) + rgt).slice(0, Math.max(width, l.length + rgt.length + 1)) + '\n';
  };
  const parts = [];
  const push = (...b) => parts.push(Uint8Array.from(b));
  const text = (s) => parts.push(ascii(s));
  push(ESC, 0x40);                     // init
  push(ESC, 0x61, 1);                  // center
  push(ESC, 0x21, 0x30); text('JAMII\n'); push(ESC, 0x21, 0x00);
  text(`${r.merchant}\n`);
  if (r.location) text(`${r.location}\n`);
  if (r.training) text('** TRAINING - NOT A REAL PAYMENT **\n');
  push(ESC, 0x61, 0);                  // left
  text('-'.repeat(width) + '\n');
  text(`${r.session}\n`);
  for (const l of r.payment.lines || []) text(line(`${l.qty} x ${l.label}`.slice(0, width - 10), String(l.amount * l.qty)));
  if (Number(r.payment.tip) > 0) text(line('Tip', String(r.payment.tip)));
  push(ESC, 0x45, 1); text(line('TOTAL ' + (r.payment.currency || 'KES'), String(r.payment.amount))); push(ESC, 0x45, 0);
  text('-'.repeat(width) + '\n');
  for (const t of r.tickets || []) text(`Ticket: ${t.ticket_no}\n`);
  text(`Receipt: ${r.payment.transactionCode || '-'}\n`);
  text(`Customer: ${r.payment.clientName || ''}\n`);
  text(`${r.paidAt}\n`);
  push(ESC, 0x61, 1); text('\nThank you!\n\n\n'); push(ESC, 0x61, 0);
  push(GS, 0x56, 0x42, 0);             // cut (ignored by printers without a cutter)
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export async function printBytes(bytes) {
  await ensure();
  for (let i = 0; i < bytes.length; i += 180) {
    const chunk = bytes.slice(i, i + 180);
    if (characteristic.properties.writeWithoutResponse) await characteristic.writeValueWithoutResponse(chunk);
    else await characteristic.writeValue(chunk);
  }
}

export const printReceipt = (receipt) => printBytes(buildReceipt(receipt));

export async function printTest() {
  await printBytes(buildReceipt({
    merchant: 'Jamii printer test', session: 'Test', paidAt: new Date().toLocaleString(), training: true,
    payment: { lines: [{ qty: 1, label: 'Test item', amount: 1 }], amount: 1, currency: 'KES', clientName: 'Test' }, tickets: [],
  }));
}

/** v6 #39: open the cash drawer wired to the receipt printer (ESC p 0 25 250) */
export async function kickDrawer() {
  if (!printerConnected()) return false;
  await printBytes(new Uint8Array([0x1b, 0x70, 0x00, 0x19, 0xfa]));
  return true;
}

/**
 * v8: QR receipt for a bill or one person's part ("Order 2"). The customer scans the printed QR to see the receipt and pay
 * all of it or a share; scanning again shows the new balance. Uses the printer's own QR command (GS ( k), so it prints sharp.
 */
export function buildBillSlip({ shop, bill, slip }, width = 32) {
  const parts = [];
  const push = (...b) => parts.push(Uint8Array.from(b));
  const text = (s) => parts.push(ascii(s));
  const line = (l = '', r = '') => { const sp = Math.max(1, width - l.length - r.length); return (l + ' '.repeat(sp) + r) + '\n'; };
  const money = (n) => Number(n).toLocaleString('en-KE', { maximumFractionDigits: 2 });
  push(ESC, 0x40); push(ESC, 0x61, 1);
  push(ESC, 0x21, 0x30); text(`${shop.name}\n`.slice(0, width + 1)); push(ESC, 0x21, 0x00);
  if (shop.location) text(`${shop.location}\n`);
  if (shop.kraPin) text(`PIN ${shop.kraPin}\n`);
  push(ESC, 0x61, 0); text('-'.repeat(width) + '\n');
  text(line(`${bill.title || 'Bill'} - ${slip.label}`.slice(0, width - 8), bill.code));
  if (bill.waiter) text(`Served by ${bill.waiter}\n`);
  text(`${new Date().toLocaleString('en-KE')}\n`);
  text('-'.repeat(width) + '\n');
  for (const i of slip.items) text(line(`${i.qty} x ${i.name}`.slice(0, width - 10), money(i.amount)));
  if (bill.servicePercent) text(line(`Service ${bill.servicePercent}%`, ''));
  if (bill.queueNo) text(`Queue no. ${bill.queueNo}\n`);
  text('-'.repeat(width) + '\n');
  push(ESC, 0x45, 1); text(line('TOTAL KES', money(slip.total))); push(ESC, 0x45, 0);
  const tx = (bill.vatPercent || 0) + (bill.levyPercent || 0);
  if (tx) { const base = slip.total / (1 + tx / 100); if (bill.vatPercent) text(line(`incl. VAT ${bill.vatPercent}%`, money(Math.round(base * bill.vatPercent) / 100))); if (bill.levyPercent) text(line(`incl. Catering levy ${bill.levyPercent}%`, money(Math.round(base * bill.levyPercent) / 100))); }
  text(line('Paid', money(slip.total - slip.due)));
  push(ESC, 0x45, 1); text(line('BALANCE KES', money(slip.due))); push(ESC, 0x45, 0);
  push(ESC, 0x61, 1); text('\nScan to pay - full or your share\n');
  const data = enc.encode(slip.link);
  const len = data.length + 3;
  push(GS, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32, 0x00);         // model 2
  push(GS, 0x28, 0x6b, 3, 0, 0x31, 0x43, 6);                   // module size
  push(GS, 0x28, 0x6b, 3, 0, 0x31, 0x45, 0x31);                // error correction M
  push(GS, 0x28, 0x6b, len & 0xff, len >> 8, 0x31, 0x50, 0x30); parts.push(data);   // store
  push(GS, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30);                // print
  text('\nM-Pesa or Jamii app. Receipt by WhatsApp.\nPowered by Jamii\n\n\n');
  push(GS, 0x56, 0x42, 0);
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
export const printBillSlip = (x) => printBytes(buildBillSlip(x));

/** v8.2 kitchen / bar ticket (KOT) for a Bluetooth receipt printer. */
export function buildKot({ station, point, code, waiter, items }, width = 32) {
  const parts = []; const push = (...b) => parts.push(Uint8Array.from(b)); const text = (s) => parts.push(ascii(s));
  push(ESC, 0x40); push(ESC, 0x61, 1); push(ESC, 0x21, 0x30); text(`${point}\n`); push(ESC, 0x21, 0x00);
  text(`${station} - ${code}${waiter ? ` - ${waiter}` : ''}\n${new Date().toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}\n`);
  push(ESC, 0x61, 0); text('-'.repeat(width) + '\n');
  for (const i of items) { push(ESC, 0x21, 0x10); text(`${i.qty} x ${i.name}\n`); push(ESC, 0x21, 0x00); if (i.person) text(`   for ${i.person}\n`); if (i.notes) { push(ESC, 0x45, 1); text(`   ** ${i.notes} **\n`); push(ESC, 0x45, 0); } }
  text('-'.repeat(width) + '\n\n\n'); push(GS, 0x56, 0x42, 0);
  const total = parts.reduce((n, p) => n + p.length, 0); const out = new Uint8Array(total); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
export const printKot = (x) => printBytes(buildKot(x));