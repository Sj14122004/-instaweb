import { useEffect, useState } from 'react'
import { Background3D, NeuralSphere } from './Scene3D'
import '../App.css'
import './LoadingScreen.css'

/** Text and an indeterminate bar under the sphere, so the wait never looks frozen. */
function LoadingLabel({ steps }: { steps: string[] }) {
  const [step, setStep] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => setStep((s) => Math.min(s + 1, steps.length - 1)), 1800)
    return () => window.clearInterval(id)
  }, [steps.length])
  return (
    <div className="home-loading">
      <p key={step} className="home-loading-text">
        {steps[step]}
        <span className="home-loading-dots" aria-hidden="true">
          <span>.</span>
          <span>.</span>
          <span>.</span>
        </span>
      </p>
      <div className="home-loading-bar" aria-hidden="true">
        <span />
      </div>
    </div>
  )
}

/**
 * Shown while a page fetches its data: the moving 3D background, the rotating neural sphere
 * and a loading label. Each message shows for a moment; the last one stays until loading ends.
 */
export default function LoadingScreen({ steps, label }: { steps: string[]; label: string }) {
  return (
    <main className="ai-page home-loading-screen" role="status" aria-label={label}>
      <Background3D />
      <NeuralSphere />
      <LoadingLabel steps={steps} />
    </main>
  )
}
