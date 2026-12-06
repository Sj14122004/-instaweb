import { useEffect, useState } from 'react'
import './LogsPanel.css'

interface LogLine {
  id: number
  level: 'info' | 'success' | 'warn' | 'error'
  message: string
  progress: number
  created_at: string
}

/** Centered pop-up with every log line of one build. Loads the logs when opened. */
export default function LogsPanel({ siteId, onClose }: { siteId: number; onClose: () => void }) {
  const [logs, setLogs] = useState<LogLine[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch(`/api/sites/${siteId}/logs`, { headers: { Accept: 'application/json' } })
      .then(async (res) => {
        if (!res.ok) throw new Error()
        setLogs((await res.json()).logs)
      })
      .catch(() => setError('Could not load the logs. Please try again.'))
  }, [siteId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="logs-backdrop" onClick={onClose}>
      <div className="logs-panel" role="dialog" aria-label="Build logs" onClick={(e) => e.stopPropagation()}>
        <div className="logs-head">
          <h2>Build logs</h2>
          <button type="button" className="logs-close" onClick={onClose} aria-label="Close logs">
            ✕
          </button>
        </div>

        {error && <p className="logs-note error">{error}</p>}
        {!logs && !error && <p className="logs-note">Loading...</p>}

        {logs && (
          <ol className="logs-list">
            {logs.map((l) => (
              <li key={l.id} className={`log log-${l.level}`}>
                <span className="log-time">{new Date(l.created_at).toLocaleTimeString()}</span>
                <span className="log-pct">{l.progress}%</span>
                <span className="log-msg">{l.message}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  )
}
