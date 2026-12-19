import * as React from 'react'

/** Shows the error instead of a blank page if something crashes while rendering. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) { console.error(error) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
        <div style={{ maxWidth: 560, border: '1px solid #e2e8f0', borderRadius: 16, padding: 24, background: '#fff' }}>
          <h1 style={{ fontSize: 20, fontWeight: 700 }}>Something went wrong</h1>
          <p style={{ marginTop: 8, color: '#475569', fontSize: 14 }}>MyFinance hit an unexpected error. Your data is safe. Try reloading the page.</p>
          <pre style={{ marginTop: 12, whiteSpace: 'pre-wrap', fontSize: 12, background: '#f8fafc', padding: 12, borderRadius: 8, color: '#b91c1c' }}>{this.state.error.message}</pre>
          <button type="button" onClick={() => window.location.reload()} style={{ marginTop: 12, padding: '8px 16px', borderRadius: 8, background: '#15803d', color: '#fff', border: 0, cursor: 'pointer' }}>Reload</button>
        </div>
      </div>
    )
  }
}
