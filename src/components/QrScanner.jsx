import { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

/**
 * Continuous camera QR scanner.
 * - onScan(text) is called for each new code
 * - `paused` ignores detections without stopping the camera (instant resume)
 * - the same code is ignored for `cooldownMs` to stop double prompts
 */
export default function QrScanner({ onScan, paused = false, cooldownMs = 4000 }) {
  const id = 'qr-' + useId().replace(/:/g, '');
  const scannerRef = useRef(null);
  const pausedRef = useRef(paused);
  const lastRef = useRef({ text: '', at: 0 });
  const onScanRef = useRef(onScan);
  const [error, setError] = useState('');
  const [torch, setTorch] = useState(false);

  pausedRef.current = paused;
  onScanRef.current = onScan;

  useEffect(() => {
    let cancelled = false;
    const scanner = new Html5Qrcode(id, { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
    scannerRef.current = scanner;
    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 12, qrbox: (w, h) => { const s = Math.floor(Math.min(w, h) * 0.7); return { width: s, height: s }; }, aspectRatio: 1 },
        (text) => {
          if (pausedRef.current) return;
          const now = Date.now();
          if (text === lastRef.current.text && now - lastRef.current.at < cooldownMs) return;
          lastRef.current = { text, at: now };
          onScanRef.current?.(text);
        },
        () => {}
      )
      .catch((e) => {
        if (!cancelled) setError(String(e?.message || e).includes('Permission')
          ? 'Camera permission denied. Allow camera access in your browser settings.'
          : /NotFound|device not found/i.test(String(e?.message || e)) ? 'This device has no camera. Type the code instead.' : 'Could not start the camera. Close other apps that use it, then open this page again.');
      });
    return () => {
      cancelled = true;
      const s = scannerRef.current;
      if (s?.isScanning) s.stop().then(() => s.clear()).catch(() => {});
    };
  }, [id, cooldownMs]);

  const toggleTorch = async () => {
    try {
      await scannerRef.current?.applyVideoConstraints({ advanced: [{ torch: !torch }] });
      setTorch(!torch);
    } catch { /* torch unsupported */ }
  };

  return (
    <div className={`scanner ${paused ? 'scanner-paused' : ''}`}>
      <div id={id} className="scanner-video" />
      <div className="scanner-frame" aria-hidden />
      <button type="button" className="torch-btn" onClick={toggleTorch} aria-label="Toggle flashlight">{torch ? '☀' : '☾'}</button>
      {error && <div className="scanner-error">{error}</div>}
    </div>
  );
}
