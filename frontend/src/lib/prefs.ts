/**
 * The user's preferences (Settings page). The server is the source of truth; a copy is kept in
 * localStorage so pages can apply them instantly (e.g. skip the intro animation) before any fetch.
 */
export interface Prefs {
  default_city: string
  intro_animations: boolean
  open_when_ready: boolean
  default_ai_model: string // '' = the app's default model
}

export const DEFAULT_PREFS: Prefs = { default_city: '', intro_animations: true, open_when_ready: true, default_ai_model: '' }

/** An AI model the owner can build with (GET /api/ai-models). */
export interface AiModel {
  id: string
  label: string
  note: string
}

/** The models on offer and the app default. */
export async function loadAiModels(): Promise<{ models: AiModel[]; default: string }> {
  const res = await fetch('/api/ai-models', { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error('Could not load the AI models.')
  return res.json()
}

const KEY = 'instaweb.prefs'

export function getPrefs(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return DEFAULT_PREFS
  }
}

/** Remember the preferences the server sent (call after any /api/me response). */
export function rememberPrefs(prefs: Partial<Prefs> | null | undefined) {
  if (!prefs) return
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...DEFAULT_PREFS, ...prefs }))
  } catch {
    /* storage full or blocked: preferences still apply from the server next time */
  }
}

/** Start animations off when the user turned them off, or the system asks for less motion. */
export function skipIntros(): boolean {
  return !getPrefs().intro_animations || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
