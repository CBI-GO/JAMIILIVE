import { Component } from 'react';
import { useLocation } from 'react-router-dom';
import { reportError } from '../errorReport.js';

// One broken screen must never blank the whole app: show a friendly card and let the person go on.
class Boundary extends Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err, info) { reportError('screen', err); try { console.error('Screen error', err, info?.componentStack); } catch { /* ignore */ } }
  componentDidUpdate(prev) { if (prev.resetKey !== this.props.resetKey && this.state.err) this.setState({ err: null }); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="crash-card" role="alert">
        <div className="crash-ico" aria-hidden>!</div>
        <h2>This screen didn’t load</h2>
        <p className="muted">Your money is safe — nothing was charged. Try again, or go back home.</p>
        <div className="row gap center-row">
          <button type="button" className="btn btn-primary" onClick={() => this.setState({ err: null })}>Try again</button>
          <a className="btn btn-ghost" href="/" onClick={(e) => { e.preventDefault(); if (window.__nav) window.__nav('/'); else { window.history.pushState({}, '', '/'); window.dispatchEvent(new PopStateEvent('popstate')); } this.setState({ err: null }); }}>Home</a>
        </div>
      </div>
    );
  }
}
export default function ErrorBoundary({ children }) {
  const loc = useLocation();
  return <Boundary resetKey={loc.pathname}>{children}</Boundary>;
}
