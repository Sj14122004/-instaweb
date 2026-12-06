import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Dashboard, { type SiteSummary } from '../components/Dashboard'
import Footer from '../components/Footer'
import LoadingScreen from '../components/LoadingScreen'
import { rememberPrefs } from '../lib/prefs'
import SidebarContent, { type SidebarUser } from '../components/SidebarContent'
import '../App.css'
import './Home.css'

type MenuState = 'closed' | 'opening' | 'open'

const LOADING_STEPS = ['Loading your account', 'Fetching your websites', 'Almost ready']
const CHARGE_MS = 450 // length of the button effect before the sidebar opens
const POLL_MS = 3000 // refresh the list this often while a build is running

export default function Home() {
  const [menu, setMenu] = useState<MenuState>('closed')
  const timer = useRef<number | undefined>(undefined)
  const [user, setUser] = useState<SidebarUser | null>(null)
  const [userLoaded, setUserLoaded] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const navigate = useNavigate()
  const [sites, setSites] = useState<SiteSummary[] | null>(null)
  const [sitesError, setSitesError] = useState<string | null>(null)

  const loadSites = useCallback(async () => {
    try {
      const res = await fetch('/api/sites', { headers: { Accept: 'application/json' } })
      if (res.status === 401) return
      if (!res.ok) throw new Error()
      setSites((await res.json()).sites)
      setSitesError(null)
    } catch {
      setSitesError('Could not load your websites. Is the backend running?')
    }
  }, [])

  useEffect(() => {
    loadSites()
  }, [loadSites])

  // Keep the cards up to date while any build is queued or running.
  const anyActive = !!sites?.some((s) => (s.status === 'queued' || s.status === 'running') && !s.stale)
  useEffect(() => {
    if (!anyActive) return
    const id = window.setInterval(loadSites, POLL_MS)
    return () => window.clearInterval(id)
  }, [anyActive, loadSites])

  // Home is for logged-in users only: load the name, or send them to log in.
  useEffect(() => {
    fetch('/api/me', { headers: { Accept: 'application/json' } })
      .then(async (res) => {
        if (res.status === 401) return navigate('/login', { replace: true })
        if (res.ok) {
          const u = (await res.json()).user ?? null
          rememberPrefs(u?.settings) // so the builder can apply them instantly
          setUser(u)
        }
        setUserLoaded(true)
      })
      .catch(() => setUserLoaded(true))
  }, [navigate])

  function toggle() {
    if (menu === 'closed') {
      setMenu('opening')
      timer.current = window.setTimeout(() => setMenu('open'), CHARGE_MS)
    } else {
      window.clearTimeout(timer.current)
      setMenu('closed')
    }
  }

  function closeMenu() {
    window.clearTimeout(timer.current)
    setMenu('closed')
  }

  // Sidebar links: close the menu, then scroll to that part of the page.
  function go(sectionId: string) {
    closeMenu()
    if (sectionId === 'top') window.scrollTo({ top: 0, behavior: 'smooth' })
    else document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function handleBuild() {
    closeMenu()
    navigate('/build')
  }

  async function logout() {
    setLoggingOut(true)
    try {
      await fetch('/api/logout', { method: 'POST', headers: { Accept: 'application/json' } })
    } finally {
      navigate('/', { replace: true })
    }
  }

  // Close with Esc; clear any pending timer on unmount.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        window.clearTimeout(timer.current)
        setMenu('closed')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(timer.current)
    }
  }, [])

  const questionCount = (sites ?? [])
    .filter((s) => s.status === 'needs_input')
    .reduce((n, s) => n + (s.questions?.length ?? 0), 0)

  // Until the name and the website list arrive, show the moving 3D background and the neural sphere.
  if (!userLoaded || (sites === null && !sitesError)) {
    return (
      <LoadingScreen steps={LOADING_STEPS} label="Loading your websites" />
    )
  }

  return (
    <main className="home">
      <nav className="navbar">
        <button
          type="button"
          className={`ai-menu-btn ${menu}`}
          onClick={toggle}
          aria-label={menu === 'closed' ? 'Open menu' : 'Close menu'}
          aria-expanded={menu === 'open'}
          aria-controls="sidebar"
        >
          <span className="ai-menu-icon" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        </button>
      </nav>

      <div className={`sidebar-backdrop ${menu === 'open' ? 'show' : ''}`} onClick={toggle} />
      <aside id="sidebar" className={`sidebar ${menu === 'open' ? 'open' : ''}`} inert={menu !== 'open'}>
        <SidebarContent
          user={user}
          questionCount={questionCount}
          onGo={go}
          onBuild={handleBuild}
          onLogout={logout}
          loggingOut={loggingOut}
        />
        <button type="button" className="sidebar-close" onClick={toggle} aria-label="Close menu">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </aside>

      <section className="home-main">
        <Dashboard
          userName={user?.name ?? null}
          sites={sites}
          loadError={sitesError}
          onBuild={handleBuild}
          onChanged={loadSites}
        />
      </section>

      <Footer />
    </main>
  )
}
