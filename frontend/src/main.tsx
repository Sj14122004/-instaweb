import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import Auth from './pages/Auth.tsx'
import Home from './pages/Home.tsx'
import Build from './pages/Build.tsx'
import SiteView from './pages/SiteView.tsx'
import PublicSite from './pages/PublicSite.tsx'
import Settings from './pages/Settings.tsx'
import Help from './pages/Help.tsx'
import Assistant from './components/Assistant.tsx'

// A fresh build page per site id, so going from a failed build to its saved form starts clean.
function BuildRoute() {
  const { siteId } = useParams()
  return <Build key={siteId ?? 'new'} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/login" element={<Auth mode="login" />} />
        <Route path="/signup" element={<Auth mode="signup" />} />
        <Route path="/home" element={<Home />} />
        <Route path="/build" element={<BuildRoute />} />
        <Route path="/build/:siteId" element={<BuildRoute />} />
        <Route path="/sites/:siteId" element={<SiteView />} />
        <Route path="/s/:slug" element={<PublicSite />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/help" element={<Help />} />
      </Routes>
      {/* AI assistant bubble on every logged-in page */}
      <Assistant />
    </BrowserRouter>
  </StrictMode>,
)
