/** Move a floating thing with a finger or the mouse. It stays inside the screen and remembers its place on this device. */
import { useEffect, useRef, useState } from 'react';

const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
/** Returns { ref, style, handlers, moved }. Spread handlers on the part people drag. moved() is true right after a drag, so a drag is not a tap. */
export function useDrag(key, edge = 10) {
  const ref = useRef(null); const justMoved = useRef(false);
  const [pos, setPos] = useState(() => read(key)); // part of the screen: { x: 0..1, y: 0..1 }
  const [, redraw] = useState(0);
  useEffect(() => { const on = () => redraw((n) => n + 1); addEventListener('resize', on); return () => removeEventListener('resize', on); }, []);
  useEffect(() => { redraw(1); }, []); // now the real size is known
  const room = () => { const el = ref.current; return { w: Math.max(1, innerWidth - (el?.offsetWidth || 56) - edge * 2), h: Math.max(1, innerHeight - (el?.offsetHeight || 56) - edge * 2) }; };
  const clamp = (n) => Math.min(1, Math.max(0, n));
  const put = (p) => { setPos(p); save(key, p); };
  const handlers = {
    onPointerDown: (e) => {
      if (e.button) return;
      const r = ref.current.getBoundingClientRect(), part = e.currentTarget, id = e.pointerId, s = { dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY, on: false }; justMoved.current = false;
      // Listen on the whole window, so a quick pull does not slip off the bar.
      const move = (v) => {
        if (v.pointerId !== id) return;
        if (!s.on) { if (Math.hypot(v.clientX - s.x, v.clientY - s.y) < 6) return; s.on = true; try { part.setPointerCapture(id); } catch { /* the finger is already up */ } }
        const m = room(); s.p = { x: clamp((v.clientX - s.dx - edge) / m.w), y: clamp((v.clientY - s.dy - edge) / m.h) }; setPos(s.p);
      };
      const end = (v) => {
        if (v.pointerId !== id) return;
        removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
        if (s.on) { justMoved.current = true; save(key, s.p); setTimeout(() => { justMoved.current = false; }, 50); }
      };
      addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    },
    onKeyDown: (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || !ref.current) return; e.preventDefault();
      const m = room(), r = ref.current.getBoundingClientRect(); put({ x: clamp((r.left - edge) / m.w + d[0] * 0.05), y: clamp((r.top - edge) / m.h + d[1] * 0.05) });
    },
  };
  const m = typeof window === 'undefined' ? { w: 1, h: 1 } : room();
  return { ref, handlers, moved: () => justMoved.current, style: pos ? { left: edge + pos.x * m.w, top: edge + pos.y * m.h, right: 'auto', bottom: 'auto', touchAction: 'none' } : { touchAction: 'none' } };
}