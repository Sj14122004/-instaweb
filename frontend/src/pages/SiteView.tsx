import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Background3D, NeuralSphere } from '../components/Scene3D'
import SiteRender, { type Photo, type SectionKey, type SiteContent } from '../components/SiteRender'
import QuestionsPanel from '../components/QuestionsPanel'
import { skipIntros } from '../lib/prefs'
import './Build.css' // the intro animation styles
import './SiteView.css'

const INTRO_MS = 2600 // the animation plays at least this long, same as the builder intro
const FADE_MS = 700

interface SiteData {
  id: number
  business_name: string | null
  city: string | null
  status: 'queued' | 'running' | 'needs_input' | 'done' | 'failed'
  content: SiteContent | null
  photos: Photo[]
  questions: { question: string }[] | null
  slug: string | null
  published: boolean
  published_at: string | null
  unpublished_changes: boolean
}

const SECTION_NAMES: Record<SectionKey, string> = {
  hero: 'headline',
  about: 'about section',
  services: 'services',
  contact: 'contact details',
  seo: 'search preview',
}

/** Send a JSON request; returns the parsed body or throws with the server's message. */
async function api(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const first = data?.errors ? Object.values(data.errors as Record<string, string[]>)[0]?.[0] : null
    throw new Error(first ?? data?.message ?? 'Something went wrong. Please try again.')
  }
  return data
}

/** The owner's view of their website: preview, edit, regenerate sections, answer questions, publish. */
export default function SiteView() {
  const { siteId } = useParams()
  const navigate = useNavigate()
  const [site, setSite] = useState<SiteData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reduced = skipIntros() // reduced motion, or "Start animations" off in Settings
  const [minTimeUp, setMinTimeUp] = useState(reduced)
  const [introGone, setIntroGone] = useState(reduced)

  const [draft, setDraft] = useState<SiteContent | null>(null) // non-null while editing
  const [busy, setBusy] = useState<string | null>(null) // 'save' | 'publish' | 'unpublish' | section key
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null)
  const [asking, setAsking] = useState(false)
  const [copied, setCopied] = useState(false)

  // Play the animation every time the page loads; fade it out once the site is ready.
  useEffect(() => {
    if (reduced) return
    const t = window.setTimeout(() => setMinTimeUp(true), INTRO_MS)
    return () => window.clearTimeout(t)
  }, [reduced])

  const ready = minTimeUp && (!!site || !!error)
  useEffect(() => {
    if (!ready || introGone) return
    const t = window.setTimeout(() => setIntroGone(true), FADE_MS)
    return () => window.clearTimeout(t)
  }, [ready, introGone])

  useEffect(() => {
    fetch(`/api/sites/${siteId}`, { headers: { Accept: 'application/json' } })
      .then(async (res) => {
        if (res.status === 401) return navigate('/login', { replace: true })
        if (res.status === 404) throw new Error('This website was not found.')
        if (!res.ok) throw new Error('Could not load the website. Please try again.')
        setSite((await res.json()).site)
      })
      .catch((e: Error) => setError(e.message))
  }, [siteId, navigate])

  const c = site?.content
  const name = site?.business_name || c?.hero?.headline || 'Website'

  useEffect(() => {
    if (site) document.title = c?.seo?.title || name
  }, [site, c, name])

  // Don't lose edits by accident.
  useEffect(() => {
    if (!draft) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [draft])

  async function run(key: string, work: () => Promise<void>) {
    setBusy(key)
    setNotice(null)
    try {
      await work()
    } catch (e) {
      setNotice({ tone: 'error', text: (e as Error).message })
    } finally {
      setBusy(null)
    }
  }

  const save = () =>
    run('save', async () => {
      const data = await api(`/api/sites/${siteId}/content`, 'PUT', { content: draft })
      setSite(data.site)
      setDraft(null)
      setNotice({
        tone: 'ok',
        text: data.site.published ? 'Saved. Click "Publish changes" to update your public website.' : 'Your changes are saved.',
      })
    })

  const regenerate = (section: SectionKey) =>
    run(section, async () => {
      const data = await api(`/api/sites/${siteId}/sections/${section}/regenerate`, 'POST')
      setSite(data.site)
      const removed: string[] = data.removed ?? []
      setNotice(
        removed.length
          ? { tone: 'warn', text: `New ${SECTION_NAMES[section]} written. ${removed.join(' ')}` }
          : { tone: 'ok', text: `New ${SECTION_NAMES[section]} written from your verified facts.` },
      )
    })

  const publish = () =>
    run('publish', async () => {
      const data = await api(`/api/sites/${siteId}/publish`, 'POST')
      setSite(data.site)
      setNotice({ tone: 'ok', text: 'Your website is live! Share the link below.' })
    })

  const unpublish = () => {
    if (!window.confirm('Take your website offline? The public link will stop working until you publish again.')) return
    run('unpublish', async () => {
      const data = await api(`/api/sites/${siteId}/publish`, 'DELETE')
      setSite(data.site)
      setNotice({ tone: 'ok', text: 'Your website is offline now.' })
    })
  }

  const publicUrl = site?.slug ? `${window.location.origin}/s/${site.slug}` : null
  async function copyLink() {
    if (!publicUrl) return
    try {
      await navigator.clipboard.writeText(publicUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      window.prompt('Copy your website link:', publicUrl)
    }
  }

  const intro = !introGone && (
    <div className={`build-intro sv-intro ${ready ? 'leaving' : ''}`} aria-hidden="true">
      <Background3D />
      <NeuralSphere />
      <div className="intro-text">
        <p className="intro-line l1">Loading your website...</p>
        <p className="intro-line l2">Putting your pages together...</p>
        <div className="intro-bar">
          <span style={{ animationDuration: `${INTRO_MS}ms` }} />
        </div>
      </div>
    </div>
  )

  if (error || !site || !c) {
    return (
      <>
        {intro}
        {ready && (
          <main className="sv-state">
            <p>{error ?? "This website hasn't been written yet."}</p>
            <button type="button" className="svb-btn" onClick={() => navigate('/home')}>
              Back to dashboard
            </button>
          </main>
        )}
      </>
    )
  }

  const editing = !!draft
  const needsInput = site.status === 'needs_input'
  const anyBusy = busy !== null

  const regenButton = (section: SectionKey) =>
    editing ? null : (
      <button
        type="button"
        className="sv-regen"
        onClick={() => regenerate(section)}
        disabled={anyBusy}
        title={`Write a fresh ${SECTION_NAMES[section]} from your verified facts`}
      >
        <span className={busy === section ? 'spin' : ''} aria-hidden="true">
          ↻
        </span>
        {busy === section ? 'Writing...' : 'Regenerate'}
      </button>
    )

  const seo = (draft ?? c).seo ?? {}

  return (
    <div className="sv">
      {intro}

      {/* ---------- Owner toolbar (not part of the public website) ---------- */}
      <div className="svb" role="toolbar" aria-label="Website tools">
        <div className="svb-row">
          <button type="button" className="svb-link" onClick={() => navigate('/home')}>
            ← Dashboard
          </button>
          <span className={`svb-status ${site.published ? 'live' : needsInput ? 'amber' : 'draft'}`}>
            {site.published ? (site.unpublished_changes ? 'Live · unpublished changes' : 'Live') : needsInput ? 'Needs your input' : 'Draft'}
          </span>

          <div className="svb-actions">
            {editing ? (
              <>
                <button type="button" className="svb-btn ghost" onClick={() => setDraft(null)} disabled={anyBusy}>
                  Cancel
                </button>
                <button type="button" className="svb-btn" onClick={save} disabled={anyBusy}>
                  {busy === 'save' ? 'Saving...' : 'Save changes'}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="svb-btn ghost" onClick={() => setDraft(structuredClone(c))} disabled={anyBusy}>
                  ✎ Edit
                </button>
                {site.published && (
                  <button type="button" className="svb-btn ghost" onClick={unpublish} disabled={anyBusy}>
                    {busy === 'unpublish' ? 'Unpublishing...' : 'Unpublish'}
                  </button>
                )}
                {(!site.published || site.unpublished_changes) && (
                  <button
                    type="button"
                    className="svb-btn publish"
                    onClick={publish}
                    disabled={anyBusy || needsInput}
                    title={needsInput ? 'Answer the open questions first: we never publish details we are unsure about.' : undefined}
                  >
                    {busy === 'publish' ? 'Publishing...' : site.published ? 'Publish changes' : 'Publish'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {site.published && publicUrl && !editing && (
          <div className="svb-row svb-url">
            <span>Public link:</span>
            <a href={publicUrl} target="_blank" rel="noreferrer">
              {publicUrl}
            </a>
            <button type="button" className="svb-mini" onClick={copyLink}>
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
        )}

        {needsInput && !editing && (
          <div className="svb-row svb-ask">
            <span>
              {site.questions?.length ?? 0} question(s) need your answer before this website can be published. We never guess.
            </span>
            <button type="button" className="svb-btn amber" onClick={() => setAsking(true)}>
              Answer questions
            </button>
          </div>
        )}

        {editing && (
          <div className="svb-row svb-hint">
            You are editing. Click any text to change it. Leave a field empty to hide it. What you type is published as you wrote it.
          </div>
        )}

        {notice && (
          <div className={`svb-row svb-notice ${notice.tone}`} role="status">
            <span>{notice.text}</span>
            <button type="button" className="svb-mini" onClick={() => setNotice(null)} aria-label="Dismiss">
              ✕
            </button>
          </div>
        )}
      </div>

      {/* ---------- How it shows up in search results ---------- */}
      <section className="sv-seo" aria-label="Search preview">
        <div className="sv-section-head">
          <span className="sv-seo-label">Search preview</span>
          {regenButton('seo')}
        </div>
        {editing ? (
          <>
            <input
              className="sv-edit sv-seo-title"
              aria-label="Search title"
              value={seo.title ?? ''}
              placeholder={name}
              onChange={(e) => setDraft({ ...draft, seo: { ...seo, title: e.target.value } })}
            />
            <textarea
              className="sv-edit sv-seo-desc"
              aria-label="Search description"
              rows={2}
              value={seo.description ?? ''}
              placeholder="One or two sentences shown under the title in Google"
              onChange={(e) => setDraft({ ...draft, seo: { ...seo, description: e.target.value } })}
            />
          </>
        ) : (
          <>
            <p className="sv-seo-title">{seo.title || name}</p>
            <p className="sv-seo-desc">{seo.description || 'No description yet.'}</p>
          </>
        )}
      </section>

      <SiteRender
        content={draft ?? c}
        businessName={site.business_name}
        city={site.city}
        photos={site.photos}
        onChange={editing ? setDraft : undefined}
        tools={regenButton}
      />

      {asking && (
        <QuestionsPanel siteId={site.id} onClose={() => setAsking(false)} onSubmitted={(id) => navigate(`/build/${id}`)} />
      )}
    </div>
  )
}
