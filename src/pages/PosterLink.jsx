import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';

/** /c/<code>: someone scanned a Jamii poster. Count the scan, then open the right page. */
export default function PosterLink() {
  const { code } = useParams(); const go = useNavigate();
  useEffect(() => { api(`/c/${code}`).then((r) => go(r.to, { replace: true })).catch(() => go('/welcome', { replace: true })); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  return <main className="page center"><p className="muted">Opening Jamii…</p></main>;
}