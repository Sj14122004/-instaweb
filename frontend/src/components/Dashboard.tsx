import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import LogsPanel from './LogsPanel'
import QuestionsPanel from './QuestionsPanel'
import './Dashboard.css'

export type SiteStatus = 'queued' | 'running' | 'needs_input' | 'done' | 'failed'

/** One build, as returned by GET /api/sites. */
export interface SiteSummary {
  id: number
  business_name: string | null
  city: string | null
  status: SiteStatus
  progress: number
  current_step: string | null
  error: string | null
  questions: { question: string; options?: string[] }[] | null
  has_content: boolean
  ai_model_label: string
  published: boolean
  slug: string | null
  updated_at: string | null
  stale: boolean
  files_count: number
}

const STATUS: Record<SiteStatus, { label: string; tone: string }> = {
  queued: { label: 'Waiting to start', tone: 'grey' },
  running: { label: 'Building', tone: 'blue' },
  needs_input: { label: 'Needs your input', tone: 'amber' },
  done: { label: 'Ready', tone: 'green' },
  failed: { label: 'Failed', tone: 'red' },
}

function formatDate(iso: string | null) {
  if (!iso) return ''
  return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}

interface Props {
  userName: string | null
  sites: SiteSummary[] | null // null = still loading
  loadError: string | null
  onBuild: () => void
  onChanged: () => void // reload the list (after delete)
}

export default function Dashboard({ userName, sites, loadError, onBuild, onChanged }: Props) {
  const navigate = useNavigate()
  const [logsFor, setLogsFor] = useState<number | null>(null)
  const [askFor, setAskFor] = useState<number | null>(null)
  const [deleting, setDeleting] = useState<number | null>(null)
  const [downloading, setDownloading] = useState<number | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const list = sites ?? []
  const building = list.filter((s) => s.status === 'queued' || s.status === 'running').length
  const ready = list.filter((s) => s.status === 'done').length
  const live = list.filter((s) => s.published).length
  const waiting = list.filter((s) => s.status === 'needs_input' && s.questions?.length)
  const questionCount = waiting.reduce((n, s) => n + (s.questions?.length ?? 0), 0)

  const stats = [
    { label: 'Total websites', value: list.length },
    { label: 'Ready', value: ready },
    { label: 'Live', value: live },
    { label: 'Building now', value: building },
    { label: 'Questions waiting', value: questionCount },
  ]

  async function remove(site: SiteSummary) {
    if (!window.confirm(`Delete "${site.business_name || 'this website'}" and all its saved inputs?`)) return
    setDeleting(site.id)
    setActionError(null)
    try {
      const res = await fetch(`/api/sites/${site.id}`, { method: 'DELETE', headers: { Accept: 'application/json' } })
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message)
      onChanged()
    } catch (e) {
      setActionError((e as Error).message || 'Could not delete. Please try again.')
    } finally {
      setDeleting(null)
    }
  }

  /** Save the whole website (index.html + photos) as a ZIP. */
  async function download(site: SiteSummary) {
    setDownloading(site.id)
    setActionError(null)
    try {
      const res = await fetch(`/api/sites/${site.id}/download`, { headers: { Accept: 'application/json' } })
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message)
      const name = /filename="?([^";]+)"?/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? `website-${site.id}.zip`
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setActionError((e as Error).message || 'Could not download the website. Please try again.')
    } finally {
      setDownloading(null)
    }
  }

  return (
    <div className="dash">
      {/* Welcome + main action */}
      <header className="dash-hero">
        <div>
          <p className="dash-eyebrow">Dashboard</p>
          <h1 className="dash-title">
            Welcome back{userName ? ', ' : ''}
            {userName && <span className="gradient">{userName}</span>}
          </h1>
          <p className="dash-sub">Turn what you have into a ready-to-publish website. We only use facts we can verify.</p>
        </div>

        <button type="button" className="build-btn" onClick={onBuild}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 2l1.8 5.4L19 9l-5.2 1.6L12 16l-1.8-5.4L5 9l5.2-1.6Z" />
            <path d="M19 14l.9 2.6L22 17.5l-2.1.9L19 21l-.9-2.6-2.1-.9 2.1-.9Z" opacity=".7" />
          </svg>
          Build my website
        </button>
      </header>

      {/* Stats */}
      <section className="dash-stats" aria-label="Overview">
        {stats.map((s) => (
          <div key={s.label} className="stat-card">
            <span className="stat-value">{sites ? s.value : '–'}</span>
            <span className="stat-label">{s.label}</span>
          </div>
        ))}
      </section>

      {/* Needs your input: the "never invent facts" rule in action */}
      {/* Always rendered, so the sidebar link has somewhere to scroll to even when nothing is waiting. */}
      <section
        id="needs-input"
        className={`needs-input ${waiting.length === 0 ? 'is-clear' : ''}`}
        aria-label="Needs your input"
      >
        <div className="needs-head">
          <span className="needs-icon" aria-hidden="true">{waiting.length > 0 ? '!' : '✓'}</span>
          <div>
            <h2>Needs your input</h2>
            <p>
              {waiting.length > 0
                ? "We won't guess. Please confirm these so your website stays accurate."
                : "You're all caught up. If a build finds conflicting facts, its questions will appear here."}
            </p>
          </div>
        </div>
        {waiting.length > 0 && (
          <ul>
            {waiting.map((site) => (
              <li key={site.id}>
                <div>
                  <strong>{site.business_name || `Website #${site.id}`}</strong>
                  {(site.questions ?? []).map((q, i) => (
                    <span key={i}>{q.question}</span>
                  ))}
                </div>
                <button type="button" className="ghost-btn" onClick={() => setAskFor(site.id)}>
                  Answer
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* My websites */}
      <section id="my-websites" aria-label="My websites">
        <div className="section-head">
          <h2>My websites</h2>
        </div>

        {loadError && <p className="dash-error">{loadError}</p>}
        {actionError && <p className="dash-error">{actionError}</p>}
        {!sites && !loadError && <p className="dash-muted">Loading your websites...</p>}

        {sites && sites.length === 0 && (
          <div className="empty-state">
            <div className="empty-orb" aria-hidden="true" />
            <h3>No websites yet</h3>
            <p>Share your business name, links and files, and AI will build your first website.</p>
            <button type="button" className="build-btn" onClick={onBuild}>
              Build your first website
            </button>
          </div>
        )}

        {sites && sites.length > 0 && (
          <div className="site-grid">
            {sites.map((site) => {
              const st = STATUS[site.status]
              const active = site.status === 'queued' || site.status === 'running'
              const name = site.business_name || `Website #${site.id}`
              return (
                <article key={site.id} className="site-card">
                  <div className="site-thumb" aria-hidden="true">
                    <span>{name.charAt(0).toUpperCase()}</span>
                  </div>
                  <div className="site-body">
                    <div className="site-top">
                      <h3>{name}</h3>
                      <span className="site-badges">
                        {site.published && <span className="status status-green">● Live</span>}
                        <span className={`status status-${site.stale ? 'red' : st.tone}`}>
                          {active && !site.stale && <span className="status-dots" />}
                          {site.stale ? 'Stuck' : st.label}
                        </span>
                      </span>
                    </div>
                    {site.city && <p className="site-city">{site.city}</p>}

                    {active && (
                      <div className="site-progress">
                        <div className="site-bar">
                          <span style={{ width: `${site.progress}%` }} />
                        </div>
                        <span className="site-pct">{site.progress}%</span>
                      </div>
                    )}
                    {site.stale ? (
                      <p className="site-note warn">
                        {site.status === 'queued'
                          ? "Hasn't started: the build worker seems to be offline. Your inputs are saved."
                          : 'Stopped responding. Your inputs are saved.'}
                      </p>
                    ) : active ? (
                      <p className="site-note">{site.current_step}...</p>
                    ) : site.status === 'failed' ? (
                      <p className="site-note error">{site.error ?? 'The build failed.'}</p>
                    ) : null}

                    <p className="site-updated">
                      {site.files_count} file(s) · {site.ai_model_label} · Updated {formatDate(site.updated_at)}
                    </p>

                    <div className="site-actions">
                      <button type="button" className="ghost-btn" onClick={() => setLogsFor(site.id)}>
                        See logs
                      </button>
                      {site.has_content && !active && (
                        <button type="button" className="ghost-btn" onClick={() => navigate(`/sites/${site.id}`)}>
                          {site.status === 'done' ? 'Open website' : 'Preview'}
                        </button>
                      )}
                      {site.status === 'done' && site.has_content && (
                        <button
                          type="button"
                          className="ghost-btn"
                          onClick={() => download(site)}
                          disabled={downloading === site.id}
                          title="Download the whole website (index.html + photos) as a ZIP"
                        >
                          {downloading === site.id ? 'Preparing...' : '⬇ Download'}
                        </button>
                      )}
                      {site.published && site.slug && (
                        <a className="ghost-btn" href={`/s/${site.slug}`} target="_blank" rel="noreferrer">
                          View live
                        </a>
                      )}
                      {site.status === 'needs_input' && (site.questions?.length ?? 0) > 0 && (
                        <button type="button" className="ghost-btn amber" onClick={() => setAskFor(site.id)}>
                          Answer questions
                        </button>
                      )}
                      {active && !site.stale && (
                        <button type="button" className="ghost-btn" onClick={() => navigate(`/build/${site.id}`)}>
                          View progress
                        </button>
                      )}
                      {(!active || site.stale) && (
                        <button type="button" className="ghost-btn" onClick={() => navigate(`/build/${site.id}`)}>
                          Open saved form
                        </button>
                      )}
                      {site.status !== 'running' && (
                        <button
                          type="button"
                          className="ghost-btn danger"
                          onClick={() => remove(site)}
                          disabled={deleting === site.id}
                        >
                          {deleting === site.id ? 'Deleting...' : 'Delete'}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      {logsFor !== null && <LogsPanel siteId={logsFor} onClose={() => setLogsFor(null)} />}
      {askFor !== null && (
        <QuestionsPanel siteId={askFor} onClose={() => setAskFor(null)} onSubmitted={(id) => navigate(`/build/${id}`)} />
      )}
    </div>
  )
}
