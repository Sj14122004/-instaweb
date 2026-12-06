import type { CSSProperties, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import './SidebarContent.css'

export interface SidebarUser {
  name: string
  email: string
}

interface Props {
  user: SidebarUser | null
  questionCount: number
  onGo: (sectionId: string) => void
  onBuild: () => void
  onLogout: () => void
  loggingOut: boolean
}

const icon = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
)

export default function SidebarContent({ user, questionCount, onGo, onBuild, onLogout, loggingOut }: Props) {
  const navigate = useNavigate()
  const items: { label: string; icon: ReactNode; onClick: () => void; badge?: number; active?: boolean }[] = [
    {
      label: 'Dashboard',
      active: true,
      onClick: () => onGo('top'),
      icon: icon(<><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>),
    },
    {
      label: 'My websites',
      onClick: () => onGo('my-websites'),
      icon: icon(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M7 6.5h.01M10 6.5h.01" /></>),
    },
    {
      label: 'Needs your input',
      badge: questionCount,
      onClick: () => onGo('needs-input'),
      icon: icon(<><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16h.01" /></>),
    },
    {
      label: 'Build new website',
      onClick: onBuild,
      icon: icon(<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z" />),
    },
    {
      label: 'Settings',
      onClick: () => navigate('/settings'),
      icon: icon(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></>),
    },
    {
      label: 'Help & support',
      onClick: () => navigate('/help'),
      icon: icon(<><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01" /></>),
    },
  ]

  return (
    <div className="sb">
      {/* Profile */}
      <div className="sb-profile sb-anim" style={{ '--i': 0 } as CSSProperties}>
        <div className="sb-avatar" aria-hidden="true">
          {user?.name.charAt(0).toUpperCase() ?? '?'}
        </div>
        <div className="sb-who">
          <strong>{user?.name ?? 'Loading...'}</strong>
          <span>{user?.email ?? ''}</span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="sb-nav" aria-label="Main">
        <p className="sb-label sb-anim" style={{ '--i': 1 } as CSSProperties}>Menu</p>
        {items.map((it, i) => (
          <button
            key={it.label}
            type="button"
            className={`sb-item sb-anim ${it.active ? 'active' : ''}`}
            style={{ '--i': i + 2 } as CSSProperties}
            onClick={it.onClick}
            aria-current={it.active ? 'page' : undefined}
          >
            {it.icon}
            <span>{it.label}</span>
            {!!it.badge && <span className="sb-badge">{it.badge}</span>}
          </button>
        ))}
      </nav>

      {/* Log out */}
      <div className="sb-bottom sb-anim" style={{ '--i': items.length + 2 } as CSSProperties}>
        <button type="button" className="sb-item sb-logout" onClick={onLogout} disabled={loggingOut}>
          {icon(<><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5M5 12h11" /></>)}
          <span>{loggingOut ? 'Logging out...' : 'Log out'}</span>
        </button>
      </div>
    </div>
  )
}
