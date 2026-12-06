import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import LoadingScreen from '../components/LoadingScreen'
import { DEFAULT_PREFS, loadAiModels, rememberPrefs, type AiModel, type Prefs } from '../lib/prefs'
import './Account.css'

interface Me {
  id: number
  name: string
  email: string
  settings: Prefs
  created_at: string | null
}

type Tab = 'profile' | 'password' | 'preferences' | 'account'
type Msg = { tone: 'ok' | 'error'; text: string } | null

const TABS: { key: Tab; label: string }[] = [
  { key: 'profile', label: 'Profile' },
  { key: 'password', label: 'Password' },
  { key: 'preferences', label: 'Preferences' },
  { key: 'account', label: 'Account' },
]

/** Send JSON; returns the body or throws with the server's first validation message. */
async function send(url: string, method: string, body: unknown) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const first = data?.errors ? Object.values(data.errors as Record<string, string[]>)[0]?.[0] : null
    throw new Error(first ?? data?.message ?? 'Something went wrong. Please try again.')
  }
  return data
}

const Message = ({ msg }: { msg: Msg }) => (msg ? <p className={`acc-msg ${msg.tone}`} role="status">{msg.text}</p> : null)

export default function Settings() {
  const navigate = useNavigate()
  const [me, setMe] = useState<Me | null>(null)
  const [stats, setStats] = useState<{ total: number; live: number } | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('profile')

  useEffect(() => {
    Promise.all([
      fetch('/api/me', { headers: { Accept: 'application/json' } }),
      fetch('/api/sites', { headers: { Accept: 'application/json' } }),
    ])
      .then(async ([meRes, sitesRes]) => {
        if (meRes.status === 401) return navigate('/login', { replace: true })
        if (!meRes.ok) throw new Error()
        const user: Me = (await meRes.json()).user
        rememberPrefs(user.settings)
        setMe(user)
        const sites: { published: boolean }[] = sitesRes.ok ? (await sitesRes.json()).sites : []
        setStats({ total: sites.length, live: sites.filter((s) => s.published).length })
      })
      .catch(() => setLoadError('Could not load your settings. Is the backend running?'))
  }, [navigate])

  if (loadError)
    return (
      <main className="acc">
        <div className="acc-wrap">
          <button type="button" className="acc-back" onClick={() => navigate('/home')}>
            ← Dashboard
          </button>
          <p className="acc-msg error">{loadError}</p>
        </div>
      </main>
    )
  if (!me) return <LoadingScreen steps={['Loading your settings', 'Almost ready']} label="Loading your settings" />

  return (
    <main className="acc">
      <div className="acc-wrap">
        <button type="button" className="acc-back" onClick={() => navigate('/home')}>
          ← Dashboard
        </button>
        <header className="acc-head">
          <h1>Settings</h1>
          <p>Manage your profile, password and how the builder behaves.</p>
        </header>

        <div className="acc-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'profile' && <ProfileCard me={me} stats={stats} onSaved={setMe} />}
        {tab === 'password' && <PasswordCard />}
        {tab === 'preferences' && <PreferencesCard me={me} onSaved={setMe} />}
        {tab === 'account' && <DeleteCard onDeleted={() => navigate('/', { replace: true })} />}
      </div>
    </main>
  )
}

/* ------------------------------------------------------------------ Profile */

function ProfileCard({ me, stats, onSaved }: { me: Me; stats: { total: number; live: number } | null; onSaved: (u: Me) => void }) {
  const [name, setName] = useState(me.name)
  const [email, setEmail] = useState(me.email)
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)
  const emailChanged = email.trim().toLowerCase() !== me.email.toLowerCase()
  const changed = name.trim() !== me.name || emailChanged

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setMsg({ tone: 'error', text: 'Please enter your name.' })
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setMsg({ tone: 'error', text: 'Please enter a valid email address.' })
    if (emailChanged && !password) return setMsg({ tone: 'error', text: 'Enter your current password to change your email.' })
    setSaving(true)
    setMsg(null)
    try {
      const data = await send('/api/me', 'PUT', { name: name.trim(), email: email.trim(), current_password: password || null })
      onSaved(data.user)
      setPassword('')
      setMsg({ tone: 'ok', text: 'Your profile is saved.' })
    } catch (err) {
      setMsg({ tone: 'error', text: (err as Error).message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="acc-card" onSubmit={submit} noValidate>
      <h2>Profile</h2>
      <div className="acc-facts">
        {me.created_at && <span>Member since {new Date(me.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</span>}
        {stats && <span>{stats.total} website(s)</span>}
        {stats && <span>{stats.live} live</span>}
      </div>
      <div className="acc-grid">
        <label className="acc-field">
          <span>Full name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={255} />
        </label>
        <label className="acc-field">
          <span>Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={255} />
          <small>You log in with this email.</small>
        </label>
      </div>
      {emailChanged && (
        <label className="acc-field">
          <span>Current password</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          <small>Needed to change your login email.</small>
        </label>
      )}
      <div className="acc-row">
        <button type="submit" className="acc-btn" disabled={saving || !changed}>
          {saving ? 'Saving...' : 'Save profile'}
        </button>
        <Message msg={msg} />
      </div>
    </form>
  )
}

/* ------------------------------------------------------------------ Password */

function PasswordCard() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!current) return setMsg({ tone: 'error', text: 'Enter your current password.' })
    if (next.length < 8) return setMsg({ tone: 'error', text: 'The new password must be at least 8 characters.' })
    if (next !== confirm) return setMsg({ tone: 'error', text: 'The new passwords do not match.' })
    setSaving(true)
    setMsg(null)
    try {
      await send('/api/me/password', 'PUT', { current_password: current, password: next, password_confirmation: confirm })
      setCurrent('')
      setNext('')
      setConfirm('')
      setMsg({ tone: 'ok', text: 'Password changed. "Remember me" on other devices has been turned off.' })
    } catch (err) {
      setMsg({ tone: 'error', text: (err as Error).message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="acc-card" onSubmit={submit} noValidate>
      <h2>Change password</h2>
      <p className="acc-desc">Use at least 8 characters. A mix of words and numbers is easiest to remember.</p>
      <label className="acc-field">
        <span>Current password</span>
        <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
      </label>
      <div className="acc-grid">
        <label className="acc-field">
          <span>New password</span>
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </label>
        <label className="acc-field">
          <span>Confirm new password</span>
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        </label>
      </div>
      <div className="acc-row">
        <button type="submit" className="acc-btn" disabled={saving}>
          {saving ? 'Changing...' : 'Change password'}
        </button>
        <Message msg={msg} />
      </div>
    </form>
  )
}

/* ------------------------------------------------------------------ Preferences */

function PreferencesCard({ me, onSaved }: { me: Me; onSaved: (u: Me) => void }) {
  const [prefs, setPrefs] = useState<Prefs>({ ...DEFAULT_PREFS, ...me.settings })
  const [models, setModels] = useState<AiModel[]>([])
  const [appDefault, setAppDefault] = useState('')

  useEffect(() => {
    loadAiModels()
      .then((d) => {
        setModels(d.models)
        setAppDefault(d.default)
      })
      .catch(() => setModels([]))
  }, [])
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)
  const changed = JSON.stringify(prefs) !== JSON.stringify({ ...DEFAULT_PREFS, ...me.settings })

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setMsg(null)
    try {
      const data = await send('/api/me/settings', 'PUT', prefs)
      rememberPrefs(data.user.settings)
      onSaved(data.user)
      setMsg({ tone: 'ok', text: 'Preferences saved.' })
    } catch (err) {
      setMsg({ tone: 'error', text: (err as Error).message })
    } finally {
      setSaving(false)
    }
  }

  const toggle = (key: 'intro_animations' | 'open_when_ready', title: string, desc: string) => (
    <label className="acc-toggle">
      <span>
        <strong>{title}</strong>
        <small>{desc}</small>
      </span>
      <input type="checkbox" role="switch" className="acc-switch" checked={prefs[key]} onChange={(e) => setPrefs({ ...prefs, [key]: e.target.checked })} />
    </label>
  )

  return (
    <form className="acc-card" onSubmit={submit} noValidate>
      <h2>Preferences</h2>
      <label className="acc-field">
        <span>Default city</span>
        <input
          value={prefs.default_city}
          onChange={(e) => setPrefs({ ...prefs, default_city: e.target.value })}
          placeholder="e.g. Jaipur"
          maxLength={255}
          autoComplete="address-level2"
        />
        <small>Filled in for you on every new build. Most of your businesses are in one city? Set it here.</small>
      </label>
      {models.length > 0 && (
        <label className="acc-field">
          <span>Default AI model</span>
          <select value={prefs.default_ai_model} onChange={(e) => setPrefs({ ...prefs, default_ai_model: e.target.value })}>
            <option value="">App default ({models.find((m) => m.id === appDefault)?.label ?? appDefault})</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}: {m.note}
              </option>
            ))}
          </select>
          <small>Pre-selected on every new build. You can still change it per website.</small>
        </label>
      )}
      <div>
        {toggle('intro_animations', 'Start animations', 'Play the short AI animation when opening the builder or a website.')}
        {toggle('open_when_ready', 'Open website when ready', 'When a build finishes, go straight to the new website.')}
      </div>
      <div className="acc-row">
        <button type="submit" className="acc-btn" disabled={saving || !changed}>
          {saving ? 'Saving...' : 'Save preferences'}
        </button>
        <Message msg={msg} />
      </div>
    </form>
  )
}

/* ------------------------------------------------------------------ Delete account */

function DeleteCard({ onDeleted }: { onDeleted: () => void }) {
  const [password, setPassword] = useState('')
  const [confirmText, setConfirmText] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)
  const ready = password.length > 0 && confirmText.trim().toUpperCase() === 'DELETE'

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!ready) return
    setDeleting(true)
    setMsg(null)
    try {
      await send('/api/me', 'DELETE', { current_password: password })
      localStorage.removeItem('instaweb.prefs')
      onDeleted()
    } catch (err) {
      setMsg({ tone: 'error', text: (err as Error).message })
      setDeleting(false)
    }
  }

  return (
    <form className="acc-card danger" onSubmit={submit} noValidate>
      <h2>Delete account</h2>
      <p className="acc-desc">
        This permanently deletes your account, every website you built (including published ones, which go offline), your uploaded files and
        your support requests. This cannot be undone. Download any website you want to keep first.
      </p>
      <div className="acc-grid">
        <label className="acc-field">
          <span>Current password</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>
        <label className="acc-field">
          <span>Type DELETE to confirm</span>
          <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="DELETE" autoComplete="off" />
        </label>
      </div>
      <div className="acc-row">
        <button type="submit" className="acc-btn danger" disabled={!ready || deleting}>
          {deleting ? 'Deleting...' : 'Delete my account'}
        </button>
        <Message msg={msg} />
      </div>
    </form>
  )
}
