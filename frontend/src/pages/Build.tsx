import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import LogsPanel from '../components/LogsPanel'
import QuestionsPanel from '../components/QuestionsPanel'
import { Background3D, NeuralSphere } from '../components/Scene3D'
import BinaryRain from '../components/BinaryRain'
import LoadingScreen from '../components/LoadingScreen'
import { getPrefs, loadAiModels, rememberPrefs, skipIntros, type AiModel } from '../lib/prefs'
import './Build.css'

const INTRO_MS = 2600 // how long the start animation plays
const FADE_MS = 700 // fade from animation to form
const MAX_FILES = 10
const MAX_MB = 10
const MAX_LINKS = 8
const ACCEPT = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.csv', '.txt']

type Phase = 'intro' | 'leaving' | 'form'

type BuildStatus = 'queued' | 'running' | 'needs_input' | 'done' | 'failed'
interface BuildState {
  id: number
  status: BuildStatus
  progress: number
  current_step: string | null
  error: string | null
  questions: { question: string }[] | null
  has_content?: boolean
  stale?: boolean // waiting/running too long: the build worker is probably offline
}
const DONE_REDIRECT_MS = 1200 // pause on "ready" before opening the new page
const FINAL: BuildStatus[] = ['done', 'needs_input', 'failed']

/** Form values the AI assistant filled in (see components/Assistant). */
export interface Prefill {
  business_name?: string
  city?: string
  google_url?: string
  social_links?: string[]
  ai_model?: string
  files?: File[] // e.g. a PDF attached in the assistant chat
}

interface SavedFile {
  id: number
  original_name: string
  size: number
}

/** Recognise the social platform from a link, to label it. */
function platformOf(url: string): { name: string; color: string } | null {
  const u = url.toLowerCase()
  if (!u.trim()) return null
  if (u.includes('instagram.')) return { name: 'Instagram', color: '#e1306c' }
  if (u.includes('facebook.') || u.includes('fb.com')) return { name: 'Facebook', color: '#1877f2' }
  if (u.includes('linkedin.')) return { name: 'LinkedIn', color: '#0a66c2' }
  if (u.includes('youtube.') || u.includes('youtu.be')) return { name: 'YouTube', color: '#ff0000' }
  if (u.includes('x.com') || u.includes('twitter.')) return { name: 'X', color: '#e5e7eb' }
  if (u.includes('wa.me') || u.includes('whatsapp.')) return { name: 'WhatsApp', color: '#25d366' }
  return { name: 'Website', color: '#a78bfa' }
}

function isUrl(value: string) {
  try {
    const u = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
    return u.hostname.includes('.')
  } catch {
    return false
  }
}

function isGoogleListing(value: string) {
  const v = value.toLowerCase()
  return isUrl(value) && (v.includes('google.') || v.includes('goo.gl') || v.includes('g.page'))
}

function fileKind(name: string) {
  const ext = name.slice(name.lastIndexOf('.')).toLowerCase()
  if (ext === '.pdf') return 'PDF'
  if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return 'IMG'
  if (ext === '.csv') return 'SHEET'
  return 'TXT'
}

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export default function Build() {
  const navigate = useNavigate()
  const { siteId } = useParams() // set when re-opening a saved form
  const editing = !!siteId
  const prefs = getPrefs()
  const reduced = skipIntros() // reduced motion, or "Start animations" off in Settings
  const [phase, setPhase] = useState<Phase>(reduced || editing ? 'form' : 'intro')

  const [businessName, setBusinessName] = useState('')
  const [city, setCity] = useState(editing ? '' : prefs.default_city) // Settings: default city
  const [googleUrl, setGoogleUrl] = useState('')
  const [models, setModels] = useState<AiModel[]>([])
  const [aiModel, setAiModel] = useState('') // '' until the list (or the saved choice) is loaded
  const [links, setLinks] = useState<string[]>([''])
  const [files, setFiles] = useState<File[]>([])
  const [savedFiles, setSavedFiles] = useState<SavedFile[]>([]) // already uploaded (editing)
  const [removedIds, setRemovedIds] = useState<number[]>([])
  const [loadingSaved, setLoadingSaved] = useState(editing)
  const [dragging, setDragging] = useState(false)
  const [fileErrors, setFileErrors] = useState<string[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const fileInput = useRef<HTMLInputElement>(null)
  const [submitting, setSubmitting] = useState(false)
  const [build, setBuild] = useState<BuildState | null>(null)
  const [shown, setShown] = useState(0) // percentage on screen, counts up smoothly
  const [showLogs, setShowLogs] = useState(false) // logs only appear after clicking See logs
  const [asking, setAsking] = useState(false) // answer-questions pop-up
  const finished = !!build && FINAL.includes(build.status)

  // Poll the build every second until it finishes.
  useEffect(() => {
    if (!build || finished) return
    const id = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/sites/${build.id}`, { headers: { Accept: 'application/json' } })
        if (res.ok) setBuild((await res.json()).site)
      } catch {
        /* keep polling */
      }
    }, 1000)
    return () => window.clearInterval(id)
  }, [build?.id, finished]) // eslint-disable-line react-hooks/exhaustive-deps

  // Count the on-screen percentage up towards the real progress.
  useEffect(() => {
    if (!build || shown >= build.progress) return
    const t = window.setTimeout(() => setShown((n) => Math.min(build.progress, n + 1)), 25)
    return () => window.clearTimeout(t)
  }, [build, shown])

  // Website built: open its (new) page, unless turned off in Settings.
  useEffect(() => {
    if (build?.status !== 'done' || shown < 100 || !prefs.open_when_ready) return
    const t = window.setTimeout(() => navigate(`/sites/${build.id}`, { replace: true }), DONE_REDIRECT_MS)
    return () => window.clearTimeout(t)
  }, [build, shown, navigate])

  // Logged-in users only.
  useEffect(() => {
    fetch('/api/me', { headers: { Accept: 'application/json' } })
      .then(async (res) => {
        if (res.status === 401) return navigate('/login', { replace: true })
        if (res.ok) rememberPrefs((await res.json()).user?.settings)
      })
      .catch(() => {})
  }, [navigate])

  // The AI models to choose from. Pre-select: saved choice > Settings default > app default.
  useEffect(() => {
    loadAiModels()
      .then(({ models: list, default: def }) => {
        setModels(list)
        setAiModel((current) => current || (list.some((m) => m.id === prefs.default_ai_model) ? prefs.default_ai_model : def))
      })
      .catch(() => setModels([])) // the server still uses its default model
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // The AI assistant can fill the form for you (it never submits it: you review, add files, then build).
  const location = useLocation()
  const prefill = (location.state as { prefill?: Prefill } | null)?.prefill
  useEffect(() => {
    if (!prefill || editing) return
    if (prefill.business_name) setBusinessName(prefill.business_name)
    if (prefill.city) setCity(prefill.city)
    if (prefill.google_url) setGoogleUrl(prefill.google_url)
    if (prefill.social_links?.length) setLinks(prefill.social_links.slice(0, MAX_LINKS))
    if (prefill.ai_model) setAiModel(prefill.ai_model)
    if (prefill.files?.length) addFiles(prefill.files) // e.g. the PDF attached in the assistant
    if (phase === 'intro') setPhase('form') // skip the intro: the user came from the chat
  }, [prefill]) // eslint-disable-line react-hooks/exhaustive-deps

  // Re-opening a saved form: load the inputs from the server.
  useEffect(() => {
    if (!siteId) return
    fetch(`/api/sites/${siteId}/inputs`, { headers: { Accept: 'application/json' } })
      .then(async (res) => {
        if (res.status === 401) return navigate('/login', { replace: true })
        if (!res.ok) throw new Error()
        const { site } = await res.json()
        setBusinessName(site.business_name ?? '')
        setCity(site.city ?? '')
        setGoogleUrl(site.google_url ?? '')
        setLinks(site.social_links?.length ? site.social_links : [''])
        setSavedFiles(site.files ?? [])
        if (site.ai_model) setAiModel(site.ai_model)
        // Still building? Show its progress instead of the form.
        if (site.status === 'queued' || site.status === 'running') setBuild(site)
      })
      .catch(() => setErrors({ form: 'Could not load your saved inputs.' }))
      .finally(() => setLoadingSaved(false))
  }, [siteId, navigate])

  // Play the start animation, then fade into the form.
  useEffect(() => {
    if (reduced || editing) return
    const t1 = window.setTimeout(() => setPhase('leaving'), INTRO_MS)
    const t2 = window.setTimeout(() => setPhase('form'), INTRO_MS + FADE_MS)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [reduced, editing])

  const keptSaved = savedFiles.filter((f) => !removedIds.includes(f.id))

  /* ---------- social links ---------- */
  const setLink = (i: number, v: string) => setLinks((ls) => ls.map((l, j) => (j === i ? v : l)))
  const addLink = () => setLinks((ls) => (ls.length < MAX_LINKS ? [...ls, ''] : ls))
  const removeLink = (i: number) => setLinks((ls) => (ls.length === 1 ? [''] : ls.filter((_, j) => j !== i)))

  /* ---------- files ---------- */
  function addFiles(list: FileList | File[]) {
    const problems: string[] = []
    const next = [...files]
    const room = MAX_FILES - keptSaved.length
    for (const file of Array.from(list)) {
      const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
      if (!ACCEPT.includes(ext)) problems.push(`${file.name}: file type not supported.`)
      else if (file.size > MAX_MB * 1024 * 1024) problems.push(`${file.name}: larger than ${MAX_MB} MB.`)
      else if (next.some((f) => f.name === file.name && f.size === file.size)) continue
      else if (next.length >= room) problems.push(`${file.name}: you can upload up to ${MAX_FILES} files.`)
      else next.push(file)
    }
    setFiles(next)
    setFileErrors(problems)
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragging(false)
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files)
  }

  /* ---------- submit ---------- */
  async function submit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    const filledLinks = links.map((l) => l.trim()).filter(Boolean)

    if (googleUrl.trim() && !isGoogleListing(googleUrl.trim())) errs.google = 'Please paste a Google Maps / Google Business link.'
    links.forEach((l, i) => {
      if (l.trim() && !isUrl(l.trim())) errs[`link-${i}`] = 'This does not look like a valid link.'
    })
    if (!businessName.trim() && !googleUrl.trim() && filledLinks.length === 0 && files.length === 0 && keptSaved.length === 0) {
      errs.form = 'Share at least one thing: a business name, a link, or a file.'
    }
    if (businessName.trim() && !city.trim() && !googleUrl.trim()) {
      errs.city = 'Add your city, so we can find the right business (many share the same name).'
    }

    setErrors(errs)
    if (Object.keys(errs).length) return

    const body = new FormData()
    body.append('business_name', businessName.trim())
    body.append('city', city.trim())
    body.append('google_url', googleUrl.trim())
    filledLinks.forEach((l) => body.append('social_links[]', l))
    files.forEach((f) => body.append('files[]', f))
    removedIds.forEach((id) => body.append('remove_files[]', String(id)))
    if (aiModel) body.append('ai_model', aiModel)

    setSubmitting(true)
    try {
      const url = editing ? `/api/sites/${siteId}/rebuild` : '/api/sites'
      const res = await fetch(url, { method: 'POST', headers: { Accept: 'application/json' }, body })
      const data = await res.json().catch(() => null)
      if (res.status === 401) return navigate('/login', { replace: true })
      if (!res.ok) {
        const first = data?.errors ? Object.values(data.errors as Record<string, string[]>)[0]?.[0] : null
        setErrors({ form: first ?? data?.message ?? 'Could not start the build. Please try again.' })
        return
      }
      setShown(0)
      setBuild(data.site)
      window.scrollTo({ top: 0 })
    } catch {
      setErrors({ form: 'Cannot reach the server. Please try again.' })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="build-page">
      {/* ---------- Re-opening a saved build: same loader as the dashboard ---------- */}
      {loadingSaved && <LoadingScreen steps={['Loading your saved inputs', 'Almost ready']} label="Loading your saved inputs" />}

      {/* ---------- Uploading: 0/1 animation until the server has the inputs ---------- */}
      {submitting && <BinaryRain text={files.length ? 'Uploading your files...' : 'Sending your details...'} />}

      {/* ---------- Start animation ---------- */}
      {phase !== 'form' && (
        <div className={`build-intro ${phase === 'leaving' ? 'leaving' : ''}`} aria-hidden="true">
          <Background3D />
          <NeuralSphere />
          <div className="intro-text">
            <p className="intro-line l1">Waking up the AI...</p>
            <p className="intro-line l2">Preparing your website builder...</p>
            <div className="intro-bar">
              <span style={{ animationDuration: `${INTRO_MS}ms` }} />
            </div>
          </div>
        </div>
      )}

      {/* ---------- Building: same animation + live percentage ---------- */}
      {build && (
        <div className={`build-intro building status-${build.status}`}>
          <Background3D />
          <NeuralSphere />
          <div className="intro-text">
            <p className="build-percent" aria-live="polite">
              {shown}
              <span>%</span>
            </p>
            <p className="build-step">
              {finished
                ? build.status === 'done'
                  ? 'Your website is ready'
                  : build.status === 'needs_input'
                    ? 'Almost there: we need your input'
                    : build.error ?? 'The build failed'
                : build.stale
                  ? build.status === 'queued'
                    ? "The build hasn't started: the build worker seems to be offline. Your inputs are saved."
                    : 'The build has stopped responding. Your inputs are saved.'
                  : (build.current_step ?? 'Starting') + '...'}
            </p>
            <div className="intro-bar">
              <span className="live" style={{ width: `${shown}%` }} />
            </div>

            {((finished && (build.status !== 'done' || !prefs.open_when_ready) && shown >= build.progress) || build.stale) && (
              <div className="finish-actions">
                {build.status === 'done' && (
                  <button type="button" className="small-btn" onClick={() => navigate(`/sites/${build.id}`)}>
                    Open website
                  </button>
                )}
                {build.status === 'needs_input' && (build.questions?.length ?? 0) > 0 && (
                  <button type="button" className="small-btn" onClick={() => setAsking(true)}>
                    Answer {build.questions!.length} question(s)
                  </button>
                )}
                {build.status === 'needs_input' && build.has_content && (
                  <button type="button" className="small-btn ghost" onClick={() => navigate(`/sites/${build.id}`)}>
                    Preview website
                  </button>
                )}
                <button type="button" className="small-btn ghost" onClick={() => setShowLogs(true)}>
                  See logs
                </button>
                {build.status !== 'done' && (
                  <button type="button" className="small-btn ghost" onClick={() => navigate(`/build/${build.id}`)}>
                    Open saved form
                  </button>
                )}
                <Link to="/home" className="small-btn ghost">
                  Dashboard
                </Link>
              </div>
            )}
          </div>

          {showLogs && <LogsPanel siteId={build.id} onClose={() => setShowLogs(false)} />}
          {asking && (
            <QuestionsPanel
              siteId={build.id}
              onClose={() => setAsking(false)}
              onSubmitted={() => {
                // Rebuild started with the answers: follow its progress right here.
                setAsking(false)
                setShown(0)
                setBuild({ ...build, status: 'queued', progress: 0, current_step: 'Waiting to start', error: null, questions: null })
              }}
            />
          )}
        </div>
      )}

      {/* ---------- Form ---------- */}
      {phase !== 'intro' && !build && (
        <form className="build-card" onSubmit={submit} noValidate>
          <Link to="/home" className="build-back">
            &larr; Back to dashboard
          </Link>

          <h1 className="build-title">
            {editing ? 'Your saved ' : 'Build my '}
            <span className="gradient">{editing ? 'inputs' : 'website'}</span>
          </h1>
          <p className="build-sub">
            {editing
              ? loadingSaved
                ? 'Loading your saved inputs...'
                : 'Everything you entered is loaded. Fix or add anything, then build again.'
              : 'Share whatever you have, in any mix. The more you give, the better your website.'}
          </p>

          <div className="build-rule">
            <span aria-hidden="true">✓</span>
            We never invent facts. If something is unclear or sources disagree, we'll ask you.
          </div>

          {/* Business */}
          <fieldset className="build-section">
            <legend>Your business</legend>
            <div className="build-row">
              <label className="field">
                <span>Business name</span>
                <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Sharma Sweets" />
              </label>
              <label className="field">
                <span>City</span>
                <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Jaipur" aria-invalid={!!errors.city} />
                {errors.city && <em className="field-error">{errors.city}</em>}
              </label>
            </div>
          </fieldset>

          {/* Online presence */}
          <fieldset className="build-section">
            <legend>Online presence</legend>

            <label className="field">
              <span>Google Business listing</span>
              <input
                value={googleUrl}
                onChange={(e) => setGoogleUrl(e.target.value)}
                placeholder="Paste your Google Maps link"
                aria-invalid={!!errors.google}
              />
              {errors.google && <em className="field-error">{errors.google}</em>}
            </label>

            <div className="field">
              <span>Social media links</span>
              <div className="link-list">
                {links.map((link, i) => {
                  const p = platformOf(link)
                  return (
                    <div key={i} className="link-row">
                      <div className="link-input">
                        <input
                          value={link}
                          onChange={(e) => setLink(i, e.target.value)}
                          placeholder="instagram.com/yourbusiness"
                          aria-label={`Social link ${i + 1}`}
                          aria-invalid={!!errors[`link-${i}`]}
                        />
                        {p && (
                          <span className="link-tag" style={{ color: p.color, borderColor: p.color }}>
                            {p.name}
                          </span>
                        )}
                      </div>
                      <button type="button" className="icon-btn" onClick={() => removeLink(i)} aria-label={`Remove link ${i + 1}`}>
                        ✕
                      </button>
                      {errors[`link-${i}`] && <em className="field-error">{errors[`link-${i}`]}</em>}
                    </div>
                  )
                })}
              </div>
              {links.length < MAX_LINKS && (
                <button type="button" className="add-btn" onClick={addLink}>
                  + Add another link
                </button>
              )}
            </div>
          </fieldset>

          {/* Files */}
          <fieldset className="build-section">
            <legend>Files</legend>
            <div
              className={`dropzone ${dragging ? 'dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => fileInput.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && fileInput.current?.click()}
            >
              <div className="drop-icon" aria-hidden="true">⇪</div>
              <p>
                <strong>Drop files here</strong> or click to browse
              </p>
              <small>
                PDF, price list (CSV/TXT), photos · up to {MAX_FILES} files, {MAX_MB} MB each
              </small>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept={ACCEPT.join(',')}
                hidden
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files)
                  e.target.value = ''
                }}
              />
            </div>

            {fileErrors.length > 0 && (
              <ul className="file-errors">
                {fileErrors.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}

            {(keptSaved.length > 0 || files.length > 0) && (
              <ul className="file-list">
                {keptSaved.map((f) => (
                  <li key={`saved-${f.id}`}>
                    <span className={`file-kind kind-${fileKind(f.original_name).toLowerCase()}`}>{fileKind(f.original_name)}</span>
                    <span className="file-name">{f.original_name}</span>
                    <span className="saved-tag">Saved</span>
                    <span className="file-size">{formatSize(f.size)}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setRemovedIds((ids) => [...ids, f.id])}
                      aria-label={`Remove ${f.original_name}`}
                    >
                      ✕
                    </button>
                  </li>
                ))}
                {files.map((f, i) => (
                  <li key={f.name + f.size}>
                    <span className={`file-kind kind-${fileKind(f.name).toLowerCase()}`}>{fileKind(f.name)}</span>
                    <span className="file-name">{f.name}</span>
                    <span className="file-size">{formatSize(f.size)}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))}
                      aria-label={`Remove ${f.name}`}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>

          {models.length > 0 && (
            <fieldset className="build-section">
              <legend>AI model</legend>
              <p className="model-hint">
                Pick the AI that builds your website. If it is busy, we switch to {models[0].label} automatically so your build still finishes.
              </p>
              <div className="model-grid" role="radiogroup" aria-label="AI model">
                {models.map((m) => (
                  <label key={m.id} className={`model-card ${aiModel === m.id ? 'on' : ''}`}>
                    <input type="radio" name="ai_model" value={m.id} checked={aiModel === m.id} onChange={() => setAiModel(m.id)} />
                    <span className="model-name">{m.label}</span>
                    <span className="model-note">{m.note}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {errors.form && <p className="build-error">{errors.form}</p>}

          <div className="build-actions">
            <Link to="/home" className="ghost-link">
              Cancel
            </Link>
            <button type="submit" className="cta build-submit" disabled={submitting}>
              {submitting ? 'Uploading...' : editing ? '✦ Rebuild with AI' : '✦ Build with AI'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
