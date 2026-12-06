import { useEffect, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import { Background3D } from '../components/Scene3D'
import Turnstile from '../components/Turnstile'
import '../App.css'
import './Auth.css'

type Mode = 'login' | 'signup'

export default function Auth({ mode }: { mode: Mode }) {
  const isLogin = mode === 'login'
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const [widgetKey, setWidgetKey] = useState(0)
  const [remember, setRemember] = useState(false)
  const navigate = useNavigate()

  // Already logged in (after login, sign-up or "Remember me")? Skip the form and go home.
  // Show nothing until we know, so the form never flashes when going Back from /home.
  const [checking, setChecking] = useState(true)
  useEffect(() => {
    fetch('/api/me', { headers: { Accept: 'application/json' } })
      .then((res) => {
        if (res.ok) navigate('/home', { replace: true })
        else setChecking(false)
      })
      .catch(() => setChecking(false))
  }, [navigate])

  // Turnstile tokens are single-use: after any failed attempt, show a fresh widget.
  function resetTurnstile() {
    setTurnstileToken(null)
    setWidgetKey((k) => k + 1)
  }

  // Pressed "Log in" before the human check finished? Wait for it, then send automatically.
  const [waitingForCheck, setWaitingForCheck] = useState(false)
  function handleToken(token: string | null) {
    if (token && waitingForCheck) {
      // Store the token right away (flushSync), so the form sends it.
      flushSync(() => {
        setTurnstileToken(token)
        setWaitingForCheck(false)
      })
      document.querySelector<HTMLFormElement>('.auth-form')?.requestSubmit()
    } else {
      setTurnstileToken(token)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    if (!isLogin && name.trim() === '') return setError('Please enter your name.')
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Please enter a valid email address.')
    if (password.length < 8) return setError('Password must be at least 8 characters.')
    if (!isLogin && password !== confirm) return setError('Passwords do not match.')
    if (!turnstileToken) {
      setError(null)
      setWaitingForCheck(true) // sent automatically once Cloudflare finishes the check
      return
    }

    const body = isLogin
      ? { email, password, remember, turnstile_token: turnstileToken }
      : { name, email, password, password_confirmation: confirm, turnstile_token: turnstileToken }

    setSubmitting(true)
    try {
      const res = await fetch(`/api/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      })
      if (res.ok) {
        navigate('/home', { replace: true })
        return
      }
      const data = await res.json().catch(() => null)
      const firstError = data?.errors ? Object.values(data.errors as Record<string, string[]>)[0]?.[0] : null
      setError(firstError ?? data?.message ?? 'Something went wrong. Please try again.')
      resetTurnstile()
    } catch {
      setError('Cannot reach the server. Please try again.')
      resetTurnstile()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    // While we check the login, the page is drawn but hidden: the human check already runs,
    // and it never flashes the form if the user turns out to be logged in.
    <main className="ai-page" style={checking ? { visibility: 'hidden' } : undefined} aria-hidden={checking || undefined}>
      <Background3D />

      <div className="auth-card">
        <Link to="/" className="auth-back">
          &larr; Back
        </Link>

        <h1 className="auth-title">
          {isLogin ? 'Welcome back' : 'Create your account'}
        </h1>
        <p className="auth-sub">
          {isLogin ? 'Log in to continue building your website.' : 'Sign up and let AI build your website.'}
        </p>

        <div className="auth-tabs">
          <Link to="/login" replace className={isLogin ? 'active' : ''}>
            Log in
          </Link>
          <Link to="/signup" replace className={!isLogin ? 'active' : ''}>
            Sign up
          </Link>
        </div>

        <form onSubmit={submit} className="auth-form" noValidate>
          {!isLogin && (
            <label>
              <span>Full name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" />
            </label>
          )}

          <label>
            <span>Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@business.com" autoComplete="email" />
          </label>

          <label>
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              autoComplete={isLogin ? 'current-password' : 'new-password'}
            />
          </label>

          {!isLogin && (
            <label>
              <span>Confirm password</span>
              <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Repeat password" autoComplete="new-password" />
            </label>
          )}

          {isLogin && (
            <div className="auth-row">
              <label className="auth-check">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember me
              </label>
              <a href="#" className="auth-link">
                Forgot password?
              </a>
            </div>
          )}

          <Turnstile key={`${mode}-${widgetKey}`} action={mode} onToken={handleToken} />

          {error && <p className="auth-error">{error}</p>}
          <button type="submit" className="cta auth-submit" disabled={submitting || waitingForCheck}>
            {submitting ? 'Please wait...' : waitingForCheck ? 'Checking you are human...' : isLogin ? 'Log in' : 'Create account'}
          </button>
        </form>

        <p className="auth-switch">
          {isLogin ? "Don't have an account? " : 'Already have an account? '}
          <Link to={isLogin ? '/signup' : '/login'} replace className="auth-link">
            {isLogin ? 'Sign up' : 'Log in'}
          </Link>
        </p>
      </div>
    </main>
  )
}
