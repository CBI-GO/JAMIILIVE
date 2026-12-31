import { useEffect, useRef, useState } from 'react';
import QrScanner from './QrScanner.jsx';

export const nfcSupported = typeof window !== 'undefined' && 'NDEFReader' in window;
const isIOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent);

/**
 * Camera QR scanner (main) with OPTIONAL NFC sticker reading (Web NFC: Chrome on Android).
 * The NFC tab only appears on phones that support it; the choice is remembered per phone.
 * onTap(payload) gets { tap: { url, uid, text } } for NFC, or { qr } for the camera.
 * - `paused` ignores reads without stopping the reader
 * - the same sticker is ignored for `cooldownMs` (no double prompts)
 */
export default function TapReader({ onTap, paused = false, cooldownMs = 4000, hint = 'Hold the Jamii sticker to the back of the phone' }) {
  const [mode, setModeRaw] = useState(() => {
    try { return nfcSupported && localStorage.getItem('tt_reader_mode') === 'nfc' ? 'nfc' : 'qr'; } catch { return 'qr'; }
  });
  const setMode = (m) => { setModeRaw(m); try { localStorage.setItem('tt_reader_mode', m); } catch { /* ignore */ } };
  const [state, setState] = useState('idle'); // idle | listening | error
  const [err, setErr] = useState('');
  const [flash, setFlash] = useState(false);
  const pausedRef = useRef(paused);
  const onTapRef = useRef(onTap);
  const lastRef = useRef({ key: '', at: 0 });
  const ctrlRef = useRef(null);
  pausedRef.current = paused;
  onTapRef.current = onTap;

  const emit = (key, payload) => {
    if (pausedRef.current) return;
    const now = Date.now();
    if (key === lastRef.current.key && now - lastRef.current.at < cooldownMs) return;
    lastRef.current = { key, at: now };
    setFlash(true); setTimeout(() => setFlash(false), 450);
    onTapRef.current?.(payload);
  };

  const start = async () => {
    setErr('');
    try {
      ctrlRef.current?.abort();
      const ctrl = new AbortController();
      ctrlRef.current = ctrl;
      const reader = new window.NDEFReader();
      await reader.scan({ signal: ctrl.signal });
      setState('listening');
      reader.onreadingerror = () => setErr('Could not read that sticker — hold it still for a second.');
      reader.onreading = ({ serialNumber, message }) => {
        let url = '', text = '';
        for (const rec of message.records) {
          try {
            if (rec.recordType === 'url' || rec.recordType === 'absolute-url') url = url || new TextDecoder().decode(rec.data);
            else if (rec.recordType === 'text') text = text || new TextDecoder(rec.encoding || 'utf-8').decode(rec.data);
          } catch { /* ignore odd records */ }
        }
        // secure stickers change URL every tap, so dedupe on the chip serial when we have it
        emit(serialNumber || url || text, { tap: { url: url || undefined, uid: serialNumber || undefined, text: text || undefined } });
      };
      try { localStorage.setItem('tt_nfc_ok', '1'); } catch { /* ignore */ }
    } catch (e) {
      setState('error');
      setErr(e?.name === 'NotAllowedError' ? 'NFC permission was denied. Allow NFC for this site in Chrome settings.' :
        e?.name === 'NotReadableError' ? 'Turn on NFC in your phone settings, then try again.' : 'Could not start NFC: ' + (e?.message || e));
    }
  };

  // Chrome remembers the permission: start automatically after the first time
  useEffect(() => {
    if (mode === 'nfc' && nfcSupported) {
      let ok = false;
      try { ok = localStorage.getItem('tt_nfc_ok') === '1'; } catch { /* ignore */ }
      if (ok) start();
    }
    return () => { ctrlRef.current?.abort(); setState('idle'); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  return (
    <div className="tap-reader">
      {nfcSupported && (
        <div className="tap-modes">
          <button type="button" className={mode === 'qr' ? 'on' : ''} onClick={() => setMode('qr')}>Scan QR</button>
          <button type="button" className={mode === 'nfc' ? 'on' : ''} onClick={() => setMode('nfc')}>NFC sticker</button>
        </div>
      )}

      {mode === 'nfc' ? (
        <div className={`nfc-pad ${state === 'listening' && !paused ? 'live' : ''} ${flash ? 'flash' : ''}`}>
          <div className="nfc-rings"><span /><span /><span /></div>
          <div className="nfc-sticker">jamii</div>
          {!nfcSupported ? (
            <div className="nfc-msg">
              {isIOS
                ? <>iPhone can't read stickers inside a web page. Keep this collection open, then hold the sticker to the <b>top</b> of the iPhone and tap the notification — Jamii opens and sends the prompt. Or use <b>Scan QR</b>.</>
                : <>This phone/browser can't read NFC. Use Chrome on an Android phone with NFC, or switch to <b>Scan QR</b>.</>}
            </div>
          ) : state === 'listening' ? (
            <div className="nfc-msg">{paused ? 'Paused — tap Next to continue' : hint}</div>
          ) : (
            <button type="button" className="btn btn-primary" onClick={start}>Start tapping</button>
          )}
          {err && <div className="nfc-err">{err}</div>}
        </div>
      ) : (
        <QrScanner onScan={(qr) => emit(qr, { qr })} paused={paused} cooldownMs={cooldownMs} />
      )}
    </div>
  );
}
